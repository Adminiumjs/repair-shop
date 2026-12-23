/** Drop-off, the first page: who is it? A few letters find them; a new customer is a name and one contact. */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { Short } from "../../components/job.tsx";
import { iconOf } from "../../components/icons.ts";
import { NotRead } from "../../components/States.tsx";
import { Btn, Card, Choose, classes, Icon, Say, SelectField, TextField, type Choice } from "../../components/ui.tsx";
import { byId, str, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { LANGUAGES, matchLanguage, NATIVE, type Language } from "../../i18n/locale.ts";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { askedFor } from "../../staff/find.ts";
import { refusalOf } from "../../staff/port.ts";
import { emptyPerson, findPeople, isMail, isPhone, personOf, readToday, tooShort, twins, type Channel, type DraftPerson, type Hit } from "../../staff/ports/counter.ts";
import { goStaff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { dropDraft, useUnsent } from "./drafts.ts";
import { DropSteps, scanned, shortMonth } from "./parts.tsx";
import { begin, from, itemFrom, personFrom, startFrom } from "./start.ts";

/** What most customers of a shop there speak. */
const SPOKEN: Record<string, Language> = { DE: "de-DE", AT: "de-DE", CH: "de-DE", FR: "fr-FR", DK: "da-DK", CZ: "cs-CZ", EG: "ar-EG", CN: "zh-CN", TW: "zh-TW" };

export default function DropOff({ port }: ScreenProps) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const [booking, setBooking] = useState<Row | null>(() => from.booking);
  const [text, setText] = useState(() => str(from.booking?.["new_name"]) ?? "");
  const [asked, setAsked] = useState(text);
  const [at, setAt] = useState(0);
  const [isNew, setNew] = useState<DraftPerson | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const unsent = useUnsent();
  useEffect(() => {
    from.booking = null;
    field.current?.focus();
  }, []);
  useEffect(() => {
    const id = setTimeout(() => setAsked(text), 160);
    return () => clearTimeout(id);
  }, [text]);
  const hits = useAsync(() => findPeople(port, asked), [port, asked]);
  const lists = useAsync(() => readToday(port), [port]);
  const kinds = useAsync(async () => byId(await port.rows("kinds")), [port]);
  const found = hits.status === "ready" ? hits.value : [];
  const typed = text.trim();
  const settled = asked.trim() === typed && hits.status !== "loading";
  const offline = hits.status === "error" && refusalOf(hits.error) === null;
  const spoken = SPOKEN[String(shop["country"])] ?? (locale as Language);

  const take = (hit: Hit) => {
    const known = personOf(hit.person, hit.jobs);
    const said = booking === null ? undefined : [itemFrom(booking)];
    begin(port, known, said ?? from.items ?? undefined, booking === null ? null : String(booking["id"]));
    from.items = null;
  };
  const fresh = () => {
    if (booking !== null) {
      const person = personFrom(booking);
      if (person.name !== "" && (person.email !== "" || person.phone !== "")) return void begin(port, person, [itemFrom(booking)], String(booking["id"]));
    }
    setNew(emptyPerson({ language: spoken, ...(isPhone(typed) ? { phone: typed, channel: "text" } : isMail(typed) ? { email: typed } : { name: typed }) }));
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setAt((n) => Math.max(0, Math.min(found.length - 1, n + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && askedFor(text).kind !== "words") {
      // A slip or a label held under the scanner here opens what it belongs to.
      e.preventDefault();
      scanned(port, t)(text);
    } else if (e.key === "Enter" && settled) {
      e.preventDefault();
      const hit = found[at];
      // Two of one name are told apart by a person, never by the Enter key.
      if (hit !== undefined && !(twins(found) && at === 0)) take(hit);
      else if (found.length === 0 && typed !== "") fresh();
    }
  };
  if (isNew !== null) return <NewCustomer start={isNew} onBack={() => setNew(null)} onDone={(person) => begin(port, person, booking === null ? (from.items ?? undefined) : [itemFrom(booking)], booking === null ? null : String(booking["id"]))} spoken={spoken} />;

  const newBtn = (label: string, main = false) => <Btn size="big" kind={main ? "main" : "plain"} icon="user-plus" onClick={fresh}>{label}</Btn>;
  const slot = str(booking?.["slot_at"]);
  return (
    <Page
      className="c-flow"
      title={t("counter.dropoff.title")}
      actions={<DropSteps at={0} />}
      act={
        booking !== null ? (
          <>
            <span className="grow" />
            <Btn size="big" icon="user-plus" kind={found.length === 0 ? "main" : "plain"} onClick={fresh}>{t("counter.who.new")}</Btn>
            {found[at] !== undefined ? <Btn size="big" kind="main" icon="check" onClick={() => take(found[at]!)}>{t("counter.who.thisPerson")}</Btn> : null}
          </>
        ) : offline || (typed.length > 1 && settled && found.length === 0) ? undefined : (
          newBtn(t("counter.who.new"))
        )
      }
    >
      <form className="c-who" role="search" onSubmit={(e) => e.preventDefault()}>
        <Icon name="user-search" size={30} />
        <input
          ref={field}
          type="search"
          autoComplete="off"
          spellCheck={false}
          aria-label={t("counter.who.find")}
          placeholder={t("counter.who.find")}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setAt(0);
          }}
          onKeyDown={keys}
        />
      </form>
      {booking !== null ? (
        <Say tone="info" icon="calendar-clock" title={slot === null ? t("counter.who.slotNoDay", { n: str(booking["new_name"]) ?? "" }) : rich("counter.who.slot", { n: <bdi>{str(booking["new_name"])}</bdi>, d: f.day(slot) })}>
          <br />
          {t(found.length > 0 ? "counter.who.same" : "counter.who.words", { x: str(booking["item_words"]) ?? str(booking["fault_words"]) ?? "" })}{" "}
          <button type="button" className="c-link" onClick={() => { setBooking(null); setText(""); }}>{t("counter.who.notBooked")}</button>
        </Say>
      ) : null}
      <div className="c-two side">
        <section className="card c-hits" aria-live="polite">
          {offline ? (
            <div className="c-none">
              <p className="big">{t("counter.who.offline")}</p>
              <p className="mut">{t("counter.who.offlineSub")}</p>
              {newBtn(typed === "" ? t("counter.who.new") : t("counter.who.newNamed", { x: typed }), true)}
            </div>
          ) : hits.status === "error" ? (
            <NotRead error={hits.error} onRetry={hits.reload} />
          ) : typed.length < 2 ? (
            <p className="empty">{t("counter.who.begin")}</p>
          ) : !settled ? null : found.length === 0 ? (
            <div className="c-none">
              <p className="big">{t("counter.who.none", { x: typed })}</p>
              {newBtn(t("counter.who.newNamed", { x: typed }), true)}
            </div>
          ) : (
            <>
              {twins(found) ? <Say tone="n" icon="users-round">{t("counter.who.twins")}</Say> : null}
              <ul>
                {found.map((h, i) => (
                  <li key={String(h.person["id"])}>
                    <button type="button" className={classes("c-hit", i === at && !twins(found) && "on")} aria-current={i === at && !twins(found) ? "true" : undefined} onClick={() => (booking !== null && i !== at ? setAt(i) : take(h))}>
                      <span>
                        <b className="who"><bdi>{str(h.person["name"])}</bdi></b>
                        <span className="mut">{str(h.person["street"]) ?? str(h.person["phone"]) ?? str(h.person["email"])}</span>
                      </span>
                      <span>
                        {h.item === null ? null : <span>{str(h.item["public_name"])}</span>}
                        {h.last === null ? null : <span className="sm mut">{t("counter.lastHere", { d: shortMonth(locale, f.dayOf(h.last)) })}</span>}
                      </span>
                      <span className="mut n">{t(h.jobs === 1 ? "counter.job1" : "counter.jobs", { n: h.jobs })}</span>
                      <Icon name="chevron-right" size={22} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <div className="col">
          {unsent.length > 0 ? (
            <Card title={t("counter.who.kept")}>
              <ul className="c-lines">
                {unsent.map((d) => (
                  <li key={d.key} className="row">
                    <button type="button" className="c-row" onClick={() => goStaff("intake", d.key)}>
                      <Icon name="wifi-off" size={22} />
                      <span className="grow">
                        <b><Short name={d.person.name} /></b>
                        <span className="mut">{rich("counter.who.keptSince", { t: f.time(d.at) })}</span>
                      </span>
                    </button>
                    <Btn kind="quiet" onClick={() => dropDraft(d.key)}>{t("counter.who.letGo")}</Btn>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <Card title={t("counter.who.booked")} right={<button type="button" className="c-link" onClick={() => goStaff("load")}>{t("nav.load")}</button>}>
            {lists.status === "ready" && lists.value.coming.length === 0 ? <p className="mut">{t("counter.today.noneComing")}</p> : null}
            {lists.status === "error" ? <p className="mut">{t("state.offline")}</p> : null}
            <ul className="c-lines">
              {(lists.status === "ready" ? lists.value.coming : []).map((b) => (
                <li key={String(b["id"])}>
                  <button
                    type="button"
                    className="c-row"
                    onClick={() => {
                      if (b["person_id"] !== null) return void startFrom(port, b);
                      setBooking(b);
                      setText(str(b["new_name"]) ?? "");
                      setAt(0);
                    }}
                  >
                    <Icon name={iconOf(kinds.status === "ready" ? kinds.value.get(String(b["kind_id"]))?.["icon"] : null)} size={22} />
                    <span className="grow">
                      <b><Short name={b["new_name"]} /></b>
                      <span className="mut">{str(b["item_words"]) ?? str(b["fault_words"])}</span>
                    </span>
                    <Icon name="chevron-right" size={20} />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </Page>
  );
}

function NewCustomer({ start, spoken, onBack, onDone }: { start: DraftPerson; spoken: Language; onBack: () => void; onDone: (person: DraftPerson) => void }) {
  const { t } = useI18n();
  // Without a provider for texts nothing goes to a phone: then it is mail, or a call.
  const texts = useStaff((s) => s.texts);
  const [name, setName] = useState(start.name);
  const [contact, setContact] = useState(start.phone || start.email);
  const [second, setSecond] = useState("");
  const [picked, setPicked] = useState<Channel | null>(null);
  const [language, setLanguage] = useState(start.language || spoken);
  const [others, setOthers] = useState(false);
  const [tried, setTried] = useState(false);
  const phone = isPhone(contact);
  const channel: Channel = picked ?? (phone && texts ? "text" : "mail");
  const wants = channel === "both" || (channel === "mail" && phone) || (channel === "text" && contact.trim() !== "" && !phone);
  const problem = (value: string, asPhone: boolean): string | null => (value.trim() === "" ? t("refused.required") : asPhone ? (isPhone(value) && !tooShort(value) ? null : t("counter.new.short")) : isMail(value) ? null : t("counter.new.badMail"));
  const [bad, bad2] = [problem(contact, phone), wants && (texts || second.trim() !== "") ? problem(second, !phone) : null];
  const noName = name.trim() === "";
  const next = () => {
    if (noName || bad !== null || bad2 !== null) return setTried(true);
    const [tel, mail] = phone ? [contact, second] : [second, contact];
    onDone({ ...start, name: name.trim().replace(/\s+/g, " "), phone: phone || wants ? tel.trim() : "", email: !phone || wants ? mail.trim() : "", language, channel, textOk: channel !== "mail" });
  };
  const first = [...new Set<Language>([spoken, "en-US", "ar-EG", "de-DE"])].slice(0, 3);
  const shown: Choice<string>[] = [...first.map((l) => ({ value: l as string, label: NATIVE[l] })), { value: "other", label: t("counter.new.another") }];
  const ways: Choice<Channel>[] = [{ value: "mail", label: t("counter.mail"), icon: "mail" }, { value: "text", label: t("counter.text"), icon: "message-square" }, { value: "both", label: t("counter.both"), icon: "mail-check" }];
  return (
    <Page
      className="c-flow"
      title={t("counter.dropoff.title")}
      onBack={onBack}
      actions={<DropSteps at={0} />}
      act={
        <>
          <span className="grow" />
          <Btn kind="main" size="big" onClick={next}>{t("counter.new.next")}</Btn>
        </>
      }
    >
      <form
        className="c-narrow"
        onSubmit={(e) => {
          e.preventDefault();
          next();
        }}
      >
        <Card title={t("counter.who.new")}>
          <div className="col c-form">
            <div className="c-pair wide">
              <TextField label={t("counter.new.name")} value={name} autoFocus={name === ""} autoComplete="off" error={tried && noName ? t("refused.required") : undefined} onChange={(e) => setName(e.target.value)} />
              <TextField label={t("counter.new.contact")} value={contact} autoFocus={name !== ""} autoComplete="off" error={tried && bad !== null ? bad : undefined} onChange={(e) => setContact(e.target.value)} />
            </div>
            {texts ? <Choose label={t("counter.new.how")} list={ways} value={channel} onPick={setPicked} /> : <p className="sm mut">{t("counter.new.noTexts")}</p>}
            {channel !== "mail" ? <p className="sm mut">{picked === null ? `${t("counter.new.because")} ` : ""}{t("counter.new.ask")}</p> : null}
            {wants ? <TextField label={t(phone ? "counter.mailAddress" : "counter.phone")} value={second} autoComplete="off" error={tried && bad2 !== null ? bad2 : undefined} onChange={(e) => setSecond(e.target.value)} /> : null}
            {others ? (
              <SelectField label={t("counter.new.language")} value={language} options={LANGUAGES.map((l) => ({ value: l, label: NATIVE[l] }))} onChange={(e) => setLanguage(e.target.value)} />
            ) : (
              <div className="c-spoken"><Choose label={t("counter.new.language")} list={shown} value={(first as string[]).includes(language) ? language : matchLanguage(language)} onPick={(v) => (v === "other" ? setOthers(true) : setLanguage(v))} /></div>
            )}
          </div>
        </Card>
        <button type="submit" className="vh" tabIndex={-1} aria-hidden="true" />
      </form>
    </Page>
  );
}
