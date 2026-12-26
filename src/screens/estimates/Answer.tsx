/**
 * What a customer says on the phone, at the counter or in a message, written down line by line. Nothing is ticked before
 * somebody says it, an answer that came first is never written over, and what stands afterwards is read back from Adminium.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Failed, useEvery, useLast, useSaving } from "../../components/saving.tsx";
import { SignaturePad, type Written } from "../../components/SignaturePad.tsx";
import { Faces, Money, UrgencyChip } from "../../components/job.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Pieces, Btn, Card, Chip, Choose, Empty, Icon, Pick, Say, TextArea, TextField } from "../../components/ui.tsx";
import { num, str, type Row } from "../../data/rows.ts";
import { formatFor } from "../../i18n/format.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { newKey, refusalOf, type StaffPort } from "../../staff/port.ts";
import { addNote, answerTo, askedOf, isPlainYes, limitOf, linesOf, mention, noteAnswer, noteAsked, readEstimates, saidAs, standOf, sumOf, todayAt, whoMay, type EstimateRead, type How, type Said } from "../../staff/ports/estimates.ts";
import { changed, goStaff, staff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { daysAgo, firstOf, itemOf, JobTitle, nameOf, onThePhone, Since, Told, toReady, useTheirWords, WriteSheet, Whose } from "./shared.tsx";

const HOW = [["phone", "phone"], ["counter", "store"], ["message", "message-square"]] as const;

export default function Answer({ port, rest }: ScreenProps) {
  const { t, locale } = useI18n();
  const version = useStaff((s) => s.version);
  const read = useAsync(() => readEstimates(port, rest, locale), [port, rest, version, locale]);
  // Another device may have written it down, or the customer: looked at again while the page is open.
  useEvery(15_000, read.reload);
  const last = useLast(read.status === "ready" ? read.value : null);
  /** The version that was being read out when the page was opened: it does not change under somebody's finger. */
  const [reading, setReading] = useState<string | null>(null);
  const [seen, setSeen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const asked = last === null ? null : askedOf(last);
  useEffect(() => {
    if (reading === null && asked?.["state"] === "sent") setReading(String(asked["id"]));
  }, [reading, asked]);

  if (last === null) {
    return (
      <Page title={t("estimates.answer.title")} onBack={() => goStaff("waiting")}>
        {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "ready" ? <Empty>{t("estimates.noJob")}</Empty> : <Loading />}
      </Page>
    );
  }
  const mine = last.estimates.find((e) => String(e["id"]) === reading) ?? asked;
  const props = { port, read: last, trouble: read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : null };
  if (mine === null) {
    return (
      <Page title={<JobTitle job={last.job} />} sub={<Whose job={last.job} person={last.person} />} onBack={() => goStaff("waiting")}>
        <Card>
          <Empty act={<Btn size="big" icon="arrow-right" onClick={() => goStaff("estimate", String(last.job["id"]))}>{t("estimates.answer.toEstimate")}</Btn>}>{t("estimates.answer.nothingSent")}</Empty>
        </Card>
      </Page>
    );
  }
  if (mine["state"] === "sent" || (reading !== null && !seen)) {
    return (
      <Take
        key={String(mine["id"])}
        {...props}
        estimate={mine}
        onSee={() => setSeen(true)}
        onNew={() => setReading(String(asked!["id"]))}
        onDone={(print) => {
          setPrinting(print);
          setSeen(true);
        }}
      />
    );
  }
  return <Given {...props} estimate={mine} print={printing} onPrinted={() => setPrinting(false)} />;
}

const Head = ({ port, read, estimate, children, act }: { port: StaffPort; read: EstimateRead; estimate: Row; children: ReactNode; act?: ReactNode }) => {
  const { rich } = useI18n();
  return (
    <Page
      className="es-page"
      title={<JobTitle job={read.job} />}
      sub={<><Whose job={read.job} person={read.person} /> · {rich("estimates.answer.sub", { n: num(estimate["version"]) ?? 1, at: <Since at={String(estimate["sent_at"] ?? estimate["created_at"])} now={port.now()} /> })}</>}
      onBack={() => goStaff("waiting")}
      act={act}
    >
      {children}
    </Page>
  );
};

function Take({ port, read, trouble, estimate, onSee, onNew, onDone }: { port: StaffPort; read: EstimateRead; trouble: ReactNode; estimate: Row; onSee: () => void; onNew: () => void; onDone: (print: boolean) => void }) {
  const { t, rich, list } = useI18n();
  const f = useFormat();
  const team = useStaff((s) => s.team);
  const signedIn = useMemo(() => str(team.find((p) => p["user_id"] === port.me().id)?.["id"]), [team, port]);
  const lines = linesOf(read, estimate);
  const asked = lines.filter((l) => l["type"] !== "note");
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [how, setHow] = useState<How | null>(() => (onThePhone.job === String(read.job["id"]) || staff.get().find.trim() !== "" ? "phone" : null));
  const [who, setWho] = useState<string | null>(() => staff.get().person);
  const [other, setOther] = useState(false);
  const [otherName, setOtherName] = useState("");
  const [message, setMessage] = useState("");
  const [back, setBack] = useState(false);
  const [asked_, setAsked] = useState("");
  const [writing, setWriting] = useState(false);
  const [tried, setTried] = useState(false);
  const [signed, setSigned] = useState(false);
  const pad = useRef<Written | null>(null);
  const hold = useCallback((p: Written) => void (pad.current = p), []);
  const press = useRef<{ words: string; key: string } | null>(null);
  const signature = useRef<{ of: Blob; ref: string } | null>(null);
  const saving = useSaving();
  const theirs = useTheirWords(read.job);

  const customer = nameOf(read.job, read.person);
  const name = other ? otherName.trim() : customer;
  const wanted = asked.filter((l) => chosen.get(String(l["id"])) === true);
  const sum = sumOf(wanted);
  const open = asked.filter((l) => !chosen.has(String(l["id"])));
  const answered = open.length === 0;
  const limit = how === "phone" || how === "message" ? limitOf(team, [signedIn, who]) : null;
  // What the shop set for a call is a word of advice: Adminium holds nobody to it.
  const above = limit !== null && sum.total > limit;
  const plain = how === "message" && isPlainYes(message, asked.length);
  const boss = above ? whoMay(team, sum.total) : null;
  const mail = str(read.person?.["email"]);
  const state = String(estimate["state"]);
  const said = answerTo(read, estimate);
  // Their own answer is in, and the line broke before the shop's note beside it was: the same press goes on.
  const half = state === "answered" && saving.failed && press.current !== null && said !== null && str(said["noted_by"]) === port.me().id;
  const over = state !== "sent" && !half;
  const lacks = open.length > 0 ? "lines" : who === null ? "who" : how === null ? "how" : how === "message" && message.trim() === "" ? "message" : name === "" ? "name" : null;

  const save = () => {
    setTried(true);
    if (lacks !== null || plain) return;
    void saving.run(async () => {
      let ref: string | null = null;
      if (how === "counter" && signed) {
        const picture = (await pad.current?.picture()) ?? null;
        if (picture !== null) {
          // Sent once: a second try after a broken save names the same file.
          if (signature.current === null || signature.current.of.size !== picture.size) signature.current = { of: picture, ref: await port.upload("spoken", "signature", picture, "signature.png") };
          ref = signature.current.ref;
        }
      }
      const answer: Said = { estimate, chosen: new Map(asked.map((l) => [String(l["id"]), chosen.get(String(l["id"])) === true])), how: how!, name, staffId: who, message: how === "message" ? message : "", signature: ref };
      const words = saidAs(answer);
      if (press.current?.words !== words) press.current = { words, key: newKey() };
      try {
        await noteAnswer(port, answer, press.current.key);
      } catch (error) {
        // Refused: somebody was quicker, or the estimate moved on. What stands is read again and shown.
        if (refusalOf(error) !== null) changed();
        throw error;
      }
      onThePhone.job = null;
      onDone(mail === null);
      changed();
    });
  };
  const note = () =>
    void saving.run(async () => {
      const asks = { estimate, how, name: name === "" ? customer : name, staffId: who, words: asked_ };
      const words = JSON.stringify([asks.how, asks.name, asks.staffId, asks.words]);
      if (press.current?.words !== words) press.current = { words, key: newKey() };
      await noteAsked(port, asks, press.current.key);
      tell(t("estimates.answer.backDone"));
      changed();
      goStaff("waiting");
    });
  const hand = () =>
    void saving.run(async () => {
      await addNote(port, read.job["id"], t("estimates.answer.handNote", {
        to: boss === null ? t("estimates.answer.colleague") : mention(boss), who: name === "" ? customer : name, n: String(estimate["version"]), sum: f.money(sum.total),
        yes: list(wanted.map((l) => str(l["title"]) ?? "")), no: list(asked.filter((l) => chosen.get(String(l["id"])) === false).map((l) => str(l["title"]) ?? "")) || t("estimates.answer.nothingElse"),
      }));
      tell(boss === null ? t("estimates.answer.handDone") : t("estimates.answer.handDoneTo", { who: firstOf(String(boss["name"])) }));
      changed();
      goStaff("waiting");
    });

  const banner = over ? (
    state === "answered" ? (
      <Say tone="info" icon={said?.["channel"] === "link" ? "link" : "pencil"} title={said?.["channel"] === "link" ? rich("estimates.answer.byLink", { who: firstOf(customer), at: f.time(String(said["created_at"])) }) : rich("estimates.answer.bySomebody", { at: said === null ? "" : f.time(String(said["created_at"])) })} act={<Btn kind="main" onClick={onSee}>{t("estimates.answer.see")}</Btn>}>
        {t("estimates.answer.noSecond")}
      </Say>
    ) : state === "superseded" || (state === "taken_back" && askedOf(read)?.["state"] === "sent") ? (
      <Say tone="warn" icon="refresh-cw" title={t("estimates.answer.newer")} act={<Btn kind="main" onClick={onNew}>{t("estimates.answer.readNew")}</Btn>}>{t("estimates.answer.newerSub")}</Say>
    ) : (
      <Say tone="warn" icon="calendar-x" title={t(state === "expired" ? "estimates.answer.ranOut" : "estimates.answer.takenBack")} act={<Btn onClick={() => goStaff("estimate", String(read.job["id"]))}>{t("estimates.answer.toEstimate")}</Btn>}>{t("estimates.answer.ranOutSub")}</Say>
    )
  ) : back ? (
    <Say tone="n" icon="phone" title={t("estimates.answer.back")} act={<Btn onClick={() => setBack(false)}>{t("estimates.answer.backAfterAll")}</Btn>}>{t("estimates.answer.backSub")}</Say>
  ) : above ? (
    <Say tone="warn" icon="circle-alert" title={t("estimates.answer.above")} act={<Btn busy={saving.busy} disabled={!answered} onClick={hand}>{boss === null ? t("estimates.answer.handOver") : t("estimates.answer.handTo", { who: firstOf(String(boss["name"])) })}</Btn>}>
      {boss === null ? rich("estimates.answer.aboveSub", { sum: <Money of={limit} /> }) : rich("estimates.answer.aboveWho", { sum: <Money of={limit} />, who: <bdi>{String(boss["name"])}</bdi> })}
    </Say>
  ) : plain ? (
    <Say tone="danger" icon="circle-x" title={t("estimates.answer.plain")} act={<Btn onClick={() => setWriting(true)}>{t("estimates.answer.writeBack")}</Btn>}>{t("estimates.answer.plainSub")}</Say>
  ) : mail === null && answered ? (
    <Say tone="warn" icon="printer" title={t("estimates.answer.noMail")}>{t("estimates.answer.noMailSub")}</Say>
  ) : null;

  const money = formatFor(theirs.locale, f.zone, port.currency()).money;
  const which = theirs.t("estimates.answer.whichWords", { list: asked.map((l, i) => `${String(i + 1)}. ${String(l["title"])}, ${money(num(l["gross"]) ?? 0)}`).join("\n"), phone: str(read.shop["phone"]) ?? "" });
  const sayWhat = (key: NonNullable<typeof lacks>) => (key === "lines" ? (open.length === 1 ? t("estimates.answer.oneOpen", { line: String(open[0]!["title"]) }) : t("estimates.answer.allLines", { n: open.length })) : t(`estimates.answer.lacks.${key}`));
  return (
    <Head
      port={port}
      read={read}
      estimate={estimate}
      act={over ? undefined : back ? (
        <>
          <span className="grow" />
          <Btn kind="main" size="big" icon="check" className="es-act" busy={saving.busy} onClick={note}>{t("estimates.answer.saveNote")}</Btn>
        </>
      ) : (
        <>
          <span className="grow es-agree" aria-live="polite">
            {lacks !== null ? (tried ? <span className="err" role="alert"><Icon name="circle-alert" />{sayWhat(lacks)}</span> : null) : plain ? null : (
              <>
                {wanted.length === 0 ? rich("estimates.answer.agreeNo", { who: <bdi>{firstOf(name)}</bdi> }) : rich("estimates.answer.agree", { who: <bdi>{firstOf(name)}</bdi>, sum: <b><Money of={sum.total} /></b> })}{" "}
                {mail === null ? t("estimates.answer.printed") : rich("estimates.answer.receipt", { who: <bdi>{firstOf(customer)}</bdi> })}
              </>
            )}
          </span>
          <Btn kind="main" size="big" icon="check" className="es-act" busy={saving.busy} disabled={plain} onClick={save}>{t(mail === null ? "estimates.answer.savePrint" : "estimates.answer.save")}</Btn>
        </>
      )}
    >
      {trouble}
      {banner}
      <Failed saving={saving} />
      <div className="es-cols answer">
        <Card title={t("estimates.answer.aloud")} sub={t("estimates.answer.aloudSub")}>
          <ul className="es-lines">
            {lines.map((l) => {
              const id = String(l["id"]);
              const title = str(l["title"]) ?? "";
              const isNote = l["type"] === "note";
              return (
                <li key={id} className="es-say">
                  <span className="what">
                    <span className="row wrap"><b>{title}</b>{str(l["urgency"]) !== null ? <UrgencyChip urgency={l["urgency"] as "safety"} /> : null}{(num(l["quantity"]) ?? 1) !== 1 ? <span className="mut">{t("estimates.times", { n: num(l["quantity"]) ?? 1 })}</span> : null}</span>
                    {str(l["note"]) !== null ? <span className="mut">{str(l["note"])}</span> : null}
                  </span>
                  {isNote ? null : <span className="sum_"><Money of={l["gross"]} /></span>}
                  {isNote ? null : (
                    <span role="group" aria-label={title} className="yns">
                      {([true, false] as const).map((v) => (
                        <Pick key={String(v)} className="yn" on={!back && chosen.get(id) === v} onPick={() => { if (over || saving.busy) return; setBack(false); setChosen(new Map(chosen).set(id, v)); }}>{t(v ? "common.yes" : "common.no")}</Pick>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {chosen.size > 0 && !back && !over ? (
            <div className="es-total">
              <span className="grow mut">{rich("estimates.vatIn", { sum: <Money of={sum.tax} /> })}</span>
              <span className="big">{f.money(sum.total)}</span>
            </div>
          ) : null}
        </Card>
        <Card>
          <div className="col es-side">
            <Faces counter team={team} value={who} onPick={setWho} />
            <Choose label={t("estimates.answer.how")} value={how} onPick={setHow} list={HOW.map(([value, icon]) => ({ value, icon, label: t(`estimates.answer.how.${value}`) }))} />
            {back ? <TextArea label={t("estimates.answer.question")} hint={t("estimates.answer.questionHint")} rows={2} maxLength={500} value={asked_} onChange={(e) => setAsked(e.target.value)} /> : how === "message" ? <TextArea label={t("estimates.answer.message")} rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} /> : null}
            <Choose label={t("estimates.answer.whoSaid")} value={other ? "other" : "customer"} onPick={(v) => setOther(v === "other")} list={[{ value: "customer", icon: "user", label: <bdi>{customer}</bdi> }, { value: "other", icon: "users", label: t("estimates.answer.somebody") }]} />
            {other ? <TextField label={t("estimates.answer.otherName")} value={otherName} maxLength={160} onChange={(e) => setOtherName(e.target.value)} /> : null}
            {how === "counter" ? <div className="fld"><SignaturePad height={132} onWritten={setSigned} hold={hold} /><span className="hint">{t("estimates.answer.signHint")}</span></div> : null}
            {over || back ? null : <Btn kind="quiet" icon="phone-call" onClick={() => { setBack(true); setChosen(new Map()); }}>{t("estimates.answer.callBack")}</Btn>}
          </div>
        </Card>
      </div>
      {writing ? <WriteSheet port={port} job={read.job} title={t("estimates.answer.writeBack")} start={which} done={t("estimates.sent")} onClose={() => setWriting(false)} /> : null}
    </Head>
  );
}

/** What was said, as it stands: nobody changes it here or anywhere. */
function Given({ port, read, trouble, estimate, print, onPrinted }: { port: StaffPort; read: EstimateRead; trouble: ReactNode; estimate: Row; print: boolean; onPrinted: () => void }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const team = useStaff((s) => s.team);
  const saving = useSaving();
  const said = answerTo(read, estimate);
  const stand = standOf(read, estimate);
  const lines = linesOf(read, estimate);
  const { job } = read;
  const id = String(job["id"]);
  const printed = useRef(false);
  useEffect(() => {
    if (!print || said === null || printed.current) return;
    printed.current = true;
    // Once the page has drawn it.
    setTimeout(() => {
      window.print?.();
      onPrinted();
    }, 60);
  }, [print, said, onPrinted]);
  if (said === null) {
    const day = str(estimate["valid_until"])?.slice(0, 10) ?? null;
    return (
      <Head port={port} read={read} estimate={estimate}>
        {trouble}
        <Say tone="warn" icon="calendar-x" title={stand === "expired" ? (day === null ? t("estimates.answer.ranOut") : daysAgo(day, todayAt(port)) === 1 ? t("estimates.ranOutYesterday") : rich("estimates.ranOutOn", { day: <span className="d">{f.day(day)}</span> })) : t("estimates.answer.takenBack")} act={<Btn kind="main" onClick={() => goStaff("estimate", id)}>{t("estimates.answer.toEstimate")}</Btn>}>
          {t("estimates.answer.ranOutSub")}
        </Say>
      </Head>
    );
  }
  const total = num(said["gross"]) ?? 0;
  // What staff wrote down beside it. An answer pressed on the page has no such note.
  const note = read.noted.get(String(estimate["id"])) ?? null;
  const accountOf = (user: unknown) => (str(user) === null ? null : str(team.find((p) => String(p["user_id"] ?? "") === String(user))?.["name"]));
  const by = str(team.find((p) => String(p["id"]) === String(note?.["noted_by_staff"] ?? ""))?.["name"]) ?? accountOf(said["noted_by"]);
  const copier = accountOf(said["copied_by"]);
  const name = str(said["name"]) ?? str(note?.["name"]) ?? nameOf(job, read.person);
  const channel = (["link", "counter", "phone", "message"] as const).find((c) => c === said["channel"]) ?? "counter";
  const fee = num(job["check_fee_agreed"]) ?? 0;
  const over = stand === "declined" && job["state"] === "waiting_approval" && (num(job["live_lines"]) ?? 0) === 0;
  const signature = port.fileUrl(note?.["signature"]);
  const facts: [string, ReactNode][] = [
    [t("estimates.given.who"), <bdi key="w">{name}</bdi>],
    [t("estimates.given.how"), t(`estimates.given.how.${channel}`)],
    [t("estimates.given.when"), f.when(String(said["said_at"] ?? said["created_at"]))],
    ...(by === null ? [] : [[t("estimates.given.by"), by] as [string, ReactNode]]),
    ...(str(note?.["words"]) === null ? [] : [[t("estimates.given.words"), t("common.quoted", { x: str(note?.["words"])! })] as [string, ReactNode]]),
    ...(str(said["copied_at"]) === null ? [] : [[t("estimates.given.copied"), copier === null ? f.when(String(said["copied_at"])) : t("estimates.given.copiedBy", { who: copier, at: f.when(String(said["copied_at"])) })] as [string, ReactNode]]),
  ];
  const list = (paper: boolean) => (
    <ul className="es-lines">
      {lines.map((l) => {
        const yes = read.said.get(String(l["id"]));
        return (
          <li key={String(l["id"])} className="es-say">
            <span className="what"><b>{str(l["title"])}</b>{!paper && str(l["note"]) !== null ? <span className="mut">{str(l["note"])}</span> : null}</span>
            {l["type"] === "note" ? null : <span className="sum_"><Money of={l["gross"]} /></span>}
            {yes === undefined ? null : paper ? <b className="es-yes">{t(yes ? "common.yes" : "common.no")}</b> : <span className="es-yes"><Chip tone={yes ? "pos" : "n"} icon={yes ? "check" : "x"}>{t(yes ? "common.yes" : "common.no")}</Chip></span>}
          </li>
        );
      })}
    </ul>
  );
  const sums = (
    <div className="es-total">
      <span className="grow mut">{rich("estimates.vatIn", { sum: <Money of={said["tax"]} /> })}</span>
      <span className="big">{f.money(total)}</span>
    </div>
  );
  const ready = () =>
    void saving.run(async () => {
      if (await toReady(port, job, t)) goStaff("waiting");
    });
  return (
    <Head
      port={port}
      read={read}
      estimate={estimate}
      act={
        <>
          <span className="grow" />
          <Btn size="big" icon="printer" onClick={() => window.print?.()}>{t("estimates.given.print")}</Btn>
          {over ? <Btn size="big" icon="arrow-right" onClick={() => goStaff("waiting")}>{t("estimates.toWaiting")}</Btn> : <Btn size="big" icon="arrow-right" onClick={() => goStaff("job", id)}>{t("estimates.toJob")}</Btn>}
          {over ? <Btn kind="main" size="big" icon="circle-check" busy={saving.busy} onClick={ready}>{t("job.state.ready")}</Btn> : <Btn kind="main" size="big" icon="check" onClick={() => goStaff("waiting")}>{t("estimates.toWaiting")}</Btn>}
        </>
      }
    >
      {trouble}
      <Told now={port.now() - Date.parse(String(said["created_at"])) < 10_000}>
      {stand === "declined" ? (
        <Say tone="n" icon="circle-x" title={t("estimates.declinedAll")}>{!over ? t("estimates.given.goesOn") : fee > 0 ? rich("estimates.given.fee", { sum: <Money of={fee} /> }) : t("estimates.given.noFee")}</Say>
      ) : (
        <Say tone="pos" icon="check" title={rich("estimates.given.yes", { who: <bdi>{firstOf(name)}</bdi>, sum: <Money of={total} /> })}>{port.now() - Date.parse(String(said["created_at"])) < 180_000 ? t("estimates.given.soon") : null}</Say>
      )}
      </Told>
      <Failed saving={saving} />
      <div className="es-cols answer">
        <Card title={t("estimates.given.title")} sub={t("estimates.given.titleSub")}>{list(false)}{sums}</Card>
        <Card>
          <dl className="es-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {signature !== null ? <img className="es-signed" src={signature} alt={t("counter.sign.there")} /> : null}
        </Card>
      </div>
      <div className="es-print" aria-hidden="true">
        <h2>{t("estimates.paper.title", { no: String(job["number"]) })}</h2>
        <p><Pieces rows={[str(read.shop["shop_name"]), str(read.shop["street"]), str(read.shop["city"]), str(read.shop["phone"])]} /></p>
        <p><b>{itemOf(job)}</b> · {rich("estimates.answer.sub", { n: num(estimate["version"]) ?? 1, at: f.when(String(estimate["sent_at"])) })}</p>
        {list(true)}
        {sums}
        <dl className="es-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p>{rich("estimates.paper.wrong", { phone: <bdi>{str(read.shop["phone"]) ?? ""}</bdi> })}</p>
      </div>
    </Head>
  );
}
