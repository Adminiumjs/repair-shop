/**
 * The customers' side of the demo: what the shop wrote to somebody, as they read it, and what they can do next. Whoever gave
 * no name has only what they took home; whoever is on the shop's website has the app's own page for customers.
 *
 * Demo build only.
 */
import { Suspense, type ReactNode } from "react";

import { Loading } from "../components/States.tsx";
import { Btn, Card, Icon, Mono } from "../components/ui.tsx";
import { idOf, num, str, type Row } from "../data/rows.ts";
import { useI18n } from "../i18n/index.tsx";
import { FormatProvider, useFormat } from "../i18n/useFormat.tsx";
import { piece } from "../lib/pieces.tsx";
import { firstOf, Own, useDemoWords } from "./Bar.tsx";
import { letterOf, type Letter, type Part } from "./letter.ts";
import { asShop, asSite, messagesOf, nameOf, stage, theShop, useStage, waitsForAnswer, type Eyes } from "./stage.ts";

const Site = piece(() => import("./Site.tsx"));

function PartOf({ part }: { part: Part }) {
  if (part.is === "heading") return <h3>{part.text}</h3>;
  if (part.is === "text") return <>{part.paras.map((p, i) => <p key={i} dir="auto">{p}</p>)}</>;
  if (part.is === "sides") return <div className="dm-sides">{part.sides.map((side, i) => <p key={i} dir="auto">{side.join("\n")}</p>)}</div>;
  if (part.is === "facts")
    return (
      <dl className="dm-facts">
        {part.lines.map((l, i) => <div key={i}><dt>{l.label}</dt><dd dir="auto">{l.value}</dd></div>)}
      </dl>
    );
  return (
    <ul className="dm-rows">
      {part.lines.map((l, i) => (
        <li key={i}>
          <span className="grow"><b dir="auto">{l.title}</b>{l.meta === "" ? null : <span className="mut" dir="auto">{l.meta}</span>}</span>
          <span>{l.amount}</span>
        </li>
      ))}
    </ul>
  );
}
/** "R-1042" is one word: no line ends inside it. */
const whole = (text: string): ReactNode => text.split(/(\b[A-Z]{1,3}-\d+)/).map((part, i) => (i % 2 === 1 ? <span key={i} style={{ whiteSpace: "nowrap" }}>{part}</span> : part));
const titleOf = (letter: Letter): string => (letter.by === "mail" ? letter.subject : letter.body);

/** What may be done about a message: an estimate is answered, everything else can be looked at from the shop. */
function Next({ eyes, message }: { eyes: Eyes; message: Row }) {
  const w = useDemoWords();
  const name = nameOf(eyes);
  const first = name === null ? null : firstOf(name);
  const job = idOf(message["job_id"]);
  const estimate = idOf(message["estimate_id"]);
  const kind = String(message["kind"]);
  const open = estimate !== null && kind.startsWith("approve") && waitsForAnswer(estimate);
  const drop = idOf(message["drop_off_id"]);
  const invoice = idOf(message["invoice_id"]);
  const look = (): void => {
    if (job !== null) void asShop("miriam", "job", job);
    else if (invoice !== null) void asShop("miriam", "invoice", invoice);
    else if (kind.startsWith("slot")) void asShop("miriam", "today");
    else void asShop("miriam", "slip", drop);
  };
  return (
    <Card title={first === null ? w("demo.mail.actSite") : w("demo.mail.act", { name: first })} className="dm-next">
      {estimate !== null && kind.startsWith("approve") ? (
        open ? (
          <div>
            <Btn kind="main" size="glove" icon="phone" onClick={() => void asShop("miriam", "answer", job)}>{w("demo.mail.call")}</Btn>
            <p className="mut">{w("demo.mail.callSub", { name: first ?? "" })} {w("demo.mail.waits")}</p>
          </div>
        ) : <p className="mut">{w("demo.mail.over")}</p>
      ) : null}
      <div className="dm-both">
        <Btn icon="arrow-right-left" onClick={look}>{w("demo.mail.shop")}</Btn>
        <Btn icon="calendar-plus" onClick={() => void asSite()}>{w("demo.mail.ask")}</Btn>
      </div>
    </Card>
  );
}

function Mail({ eyes }: { eyes: Eyes }) {
  const { locale } = useI18n();
  const w = useDemoWords();
  const f = useFormat();
  const at = useStage((s) => s.letter);
  const list = messagesOf(eyes).map((message) => ({ message, letter: letterOf(theShop(), message, locale) })).filter((m): m is { message: Row; letter: Letter } => m.letter !== null);
  const on = list.find((m) => String(m.message["id"]) === at);
  const name = nameOf(eyes);
  return (
    <main id="main" className="dm-mail" data-open={on !== undefined} tabIndex={-1}>
      <header>
        <h1>{name === null ? w("demo.mail.siteTitle") : w("demo.mail.title", { name })}</h1>
        <p className="mut">{w("demo.mail.sub")}</p>
      </header>
      {list.length === 0 ? <Card><p>{w("demo.mail.none")}</p></Card> : (
        <div className="dm-two">
          <nav className="card" aria-label={w("demo.mail.all")}>
            <ul>
              {list.map(({ message, letter }) => (
                <li key={String(message["id"])}>
                  <button type="button" aria-current={message === on?.message ? "true" : undefined} onClick={() => stage.set({ letter: String(message["id"]) })}>
                    <Icon name={letter.by === "mail" ? "mail" : "message-square"} size={20} />
                    <span className="grow"><b dir="auto">{whole(titleOf(letter))}</b><span className="mut">{f.when(String(message["sent_at"]))}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {on === undefined ? null : (
            <div className="dm-read">
              <Btn className="dm-back" icon="arrow-left" onClick={() => stage.set({ letter: null })}>{w("demo.mail.all")}</Btn>
              <article className="card dm-letter">
                <p className="mut">{on.letter.by === "text" ? `${w("demo.mail.text")} · ` : null}{w("demo.mail.to", { to: str(on.message["to_address"]) ?? "" })} · {f.when(String(on.message["sent_at"]))}</p>
                {on.letter.by === "text" ? <p className="dm-bubble" dir="auto">{on.letter.body}</p> : (
                  <>
                    <h2 dir="auto">{whole(on.letter.subject)}</h2>
                    {on.letter.parts.map((part, i) => <PartOf key={i} part={part} />)}
                    <p className="dm-foot" dir="auto">{on.letter.footer}</p>
                  </>
                )}
              </article>
              <Next eyes={eyes} message={on.message} />
            </div>
          )}
        </div>
      )}
    </main>
  );
}

/** A quick job without a name: the till printed a receipt, and that is all there is. */
function Nobody() {
  const { list } = useI18n();
  const w = useDemoWords();
  const f = useFormat();
  const shop = theShop();
  const job = shop.rows.get("jobs")!.filter((j) => (j["quick"] === true || j["quick"] === 1) && idOf(j["person_id"]) === null && j["state"] === "collected").sort((a, b) => Date.parse(String(a["created_at"])) - Date.parse(String(b["created_at"]))).at(-1)!;
  const invoice = shop.invoiceOf(job["id"]);
  const paid = shop.rows.get("payments")!.find((p) => String(p["invoice_id"]) === String(invoice?.["id"]));
  const lines = shop.rows.get("job_lines")!.filter((l) => String(l["job_id"]) === String(job["id"]));
  return (
    <main id="main" className="dm-mail" tabIndex={-1}>
      <header>
        <h1>{w("demo.nobody.title")}</h1>
        <p className="mut">{w("demo.nobody.sub")}</p>
      </header>
      <article className="card dm-letter dm-paper">
        <h2>{str(shop.rows.get("settings")![0]?.["shop_name"])}</h2>
        <dl className="dm-facts">
          {paid === undefined ? null : <div><dt>{w("demo.nobody.receipt")}</dt><dd><Mono>{str(paid["till_receipt_no"]) ?? ""}</Mono></dd></div>}
          <div><dt>{w("demo.nobody.job")}</dt><dd><Mono>{str(job["number"]) ?? ""}</Mono></dd></div>
          {str(job["public_title"]) === null ? null : <div><dt>{w("demo.nobody.item")}</dt><dd dir="auto">{str(job["public_title"])}</dd></div>}
          <div><dt>{w("demo.nobody.done")}</dt><dd dir="auto">{list(lines.map((l) => str(l["title"]) ?? ""))}</dd></div>
          <div><dt>{w("demo.nobody.price")}</dt><dd>{f.money(num(invoice?.["total"]) ?? lines.reduce((sum, l) => sum + (num(l["gross"]) ?? 0), 0))}</dd></div>
        </dl>
        <p className="mut">{f.when(String(paid?.["paid_at"] ?? job["created_at"]))}</p>
      </article>
    </main>
  );
}

export default function CustomerSide() {
  const { eyes, letter } = useStage((s) => s);
  const shop = theShop();
  if (eyes.side === "site" && letter === null) return <Suspense fallback={<Own><Loading /></Own>}><Site /></Suspense>;
  return (
    <FormatProvider zone={shop.zone} currency="EUR">
      <Own className="dm-page">{eyes.side === "nobody" ? <Nobody /> : <Mail eyes={eyes} />}</Own>
    </FormatProvider>
  );
}
