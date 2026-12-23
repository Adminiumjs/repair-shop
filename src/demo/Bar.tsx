/**
 * What stands above the shop in the demo and is no part of it: whose eyes it is seen through, the stories, a new start; under
 * it the story on show, or the five steps to try.
 *
 * Demo build only.
 */
import { useState, type ReactNode } from "react";

import { Sheet } from "../components/Sheet.tsx";
import { Btn, classes, Icon, IconBtn, Initials, type IconName } from "../components/ui.tsx";
import { idOf, str } from "../data/rows.ts";
import { SAMPLE_PEOPLE } from "../data/sample/index.ts";
import { useI18n } from "../i18n/index.tsx";
import { tell, useStaff } from "../staff/state.ts";
import { STEPS } from "./steps.ts";
import { asCustomer, asShop, asSite, customerOf, nameOf, newCustomers, personOf, progress, sideOf, stage, startOver, takeStep, tellStory, theShop, useStage, type Eyes } from "./stage.ts";
import { STORIES, storyOf, type Story } from "./stories.ts";
import { demoWord, type DemoWord } from "./words.ts";

export function useDemoWords(): (key: DemoWord, values?: Record<string, string>) => string {
  const { locale } = useI18n();
  return (key, values) => demoWord(locale, key, values);
}
export const firstOf = (name: string): string => name.split(" ")[0]!;

/** Around everything of the demo's own: the app's look, its light and its reading direction. */
export function Own({ className, children }: { className?: string; children: ReactNode }) {
  const { locale, dir } = useI18n();
  const theme = useStaff((s) => s.theme);
  return (
    <div className={classes("rs dm", className)} data-theme={theme} dir={dir} lang={locale}>
      {children}
    </div>
  );
}
function useWho(eyes: Eyes): { name: string; role: string; icon: IconName | null } {
  const { t } = useI18n();
  const w = useDemoWords();
  if (eyes.side === "shop") {
    const { roles } = personOf(eyes.id);
    return { name: nameOf(eyes)!, role: t(`role.${roles[0] as "counter" | "manager" | "technician" | "technician-prices"}`), icon: null };
  }
  if (eyes.side === "customer") return { name: nameOf(eyes) ?? "", role: w("demo.role.customer"), icon: null };
  return { name: w(eyes.side === "site" ? "demo.role.site" : "demo.role.nobody"), role: w("demo.role.customer"), icon: eyes.side === "site" ? "globe" : "user-round" };
}

export function Bar() {
  const w = useDemoWords();
  const eyes = useStage((s) => s.eyes);
  const who = useWho(eyes);
  return (
    <section className="dm-bar" data-side={sideOf(eyes)} aria-label={w("demo.bar")}>
      <span className="dm-mark">{w("demo.bar")}</span>
      <button type="button" className="dm-who" aria-haspopup="dialog" aria-label={w("demo.whose", { name: who.name, role: who.role })} onClick={() => stage.set({ open: "who" })}>
        {who.icon === null ? <Initials name={who.name} size={32} /> : <span className="ini" style={{ width: 32, height: 32 }}><Icon name={who.icon} /></span>}
        <span className="dm-name">
          <b><bdi>{who.name}</bdi></b>
          {who.icon === null ? <span>{who.role}</span> : null}
        </span>
        <Icon name="chevron-down" />
      </button>
      <span className="grow" />
      <button type="button" className="dm-act" aria-haspopup="dialog" onClick={() => stage.set({ open: "stories" })}>
        <Icon name="book-open" size={20} />
        <span>{w("demo.stories")}</span>
      </button>
      <button type="button" className="dm-act dm-again" aria-label={w("demo.again")} onClick={() => void startOver().then(() => tell(w("demo.againDone")))}>
        <Icon name="rotate-ccw" size={20} />
        <span aria-hidden="true">{w("demo.again")}</span>
      </button>
    </section>
  );
}

const told = (story: Story, side: "shop" | "customer"): DemoWord => `demo.${story.id}.${side}` as DemoWord;
const titled = (story: Story): DemoWord => `demo.${story.id}.title` as DemoWord;
/** The story on show, from the side it is seen, and the way to the other side. */
function StoryStrip({ story, side }: { story: Story; side: "shop" | "customer" }) {
  const w = useDemoWords();
  const n = STORIES.indexOf(story);
  const customer = customerOf(story);
  const other = side === "shop" ? customer : personOf(story.as).name;
  return (
    <section className="dm-strip" data-side={side} aria-label={w(titled(story))}>
      <span className="dm-no" aria-hidden="true">{n + 1}</span>
      <div className="dm-say">
        <b>{w(titled(story))}</b> <span>{w(told(story, side), { first: firstOf(customer ?? "") })}</span>
      </div>
      <div className="dm-do">
        <Btn icon="arrow-right-left" kind="main" onClick={() => void tellStory(story.id, side === "shop" ? "customer" : "shop")}>{other === null ? w("demo.seeNobody") : w("demo.see", { name: firstOf(other) })}</Btn>
        <Btn onClick={() => void tellStory(STORIES[(n + 1) % STORIES.length]!.id, side)}>{w("demo.next")}</Btn>
        <IconBtn icon="x" quiet label={w("demo.close")} onClick={() => stage.set({ story: null })} />
      </div>
    </section>
  );
}
function StepsStrip() {
  const w = useDemoWords();
  const [all, setAll] = useState(false);
  const { done, next } = progress();
  return (
    <section className="dm-strip dm-steps" aria-label={w("demo.steps.title")}>
      <div className="dm-say">
        <b>{next === null ? w("demo.steps.done") : w("demo.steps.title")}</b>{" "}
        <span className="dm-dots" role="img" aria-label={w("demo.steps.of", { n: String(done) })}>
          {STEPS.map((s, i) => <i key={s} className={i < done ? "on" : undefined} />)}
        </span>{" "}
        <span>{next === null ? w("demo.steps.doneSub") : `${String(done + 1)}. ${w(`demo.steps.${next}`)}`}</span>
      </div>
      <div className="dm-do">
        {next === null ? <Btn icon="rotate-ccw" onClick={() => void startOver()}>{w("demo.again")}</Btn> : <Btn kind="main" onClick={() => void takeStep()}>{w(`demo.steps.${next}Do`)}</Btn>}
        <IconBtn icon={all ? "chevron-up" : "chevron-down"} quiet label={w("demo.steps.all")} aria-expanded={all} onClick={() => setAll(!all)} />
        <IconBtn icon="x" quiet label={w("demo.steps.hide")} onClick={() => stage.set({ steps: false })} />
      </div>
      {all ? (
        <ol className="dm-all">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={s === next ? "step" : undefined} data-done={i < done}>
              <span className="dm-no">{i < done ? <Icon name="check" /> : i + 1}</span>
              {w(`demo.steps.${s}`)}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
export function Strip() {
  const { story, eyes, steps } = useStage((s) => s);
  const on = storyOf(story);
  if (on !== null) return <StoryStrip story={on} side={sideOf(eyes)} />;
  return steps ? <StepsStrip /> : null;
}

/** Everybody the shop can be looked at as. */
function WhoSheet() {
  const w = useDemoWords();
  const eyes = useStage((s) => s.eyes);
  const shop = theShop();
  const close = () => stage.set({ open: null });
  const here = (e: Eyes): boolean => JSON.stringify(e) === JSON.stringify(eyes);
  const one = (e: Eyes, name: string, sub: string, go: () => void, icon?: IconName) => (
    <li key={JSON.stringify(e)}>
      <button type="button" aria-current={here(e) ? "true" : undefined} onClick={() => { stage.set({ story: null }); go(); }}>
        {icon === undefined ? <Initials name={name} size={36} /> : <span className="ini" style={{ width: 36, height: 36 }}><Icon name={icon} /></span>}
        <span className="dm-name">
          <b><bdi>{name}</bdi></b>
          <span>{sub}</span>
        </span>
        {here(e) ? <Icon name="check" size={20} /> : null}
      </button>
    </li>
  );
  const told = [...new Set(STORIES.map((s) => s.customer(shop)).filter((id): id is string => id !== null))];
  const customer = (id: string) => {
    const jobs = shop.rows.get("jobs")!.filter((j) => idOf(j["person_id"]) === id);
    const job = jobs.find((j) => j["ended"] !== true && j["ended"] !== 1) ?? jobs.at(-1);
    return one({ side: "customer", id }, nameOf({ side: "customer", id }) ?? "", job === undefined ? "" : `${str(job["public_title"]) ?? ""} · ${str(job["number"]) ?? ""}`, () => asCustomer(id));
  };
  const fresh = newCustomers();
  return (
    <Sheet title={w("demo.pick.title")} onClose={close}>
      <p className="mut">{w("demo.pick.sub")}</p>
      <h3>{w("demo.pick.shop")}</h3>
      <ul className="dm-people">{SAMPLE_PEOPLE.map((p) => one({ side: "shop", id: p.id }, p.name, w(`demo.do.${p.id}` as DemoWord), () => void asShop(p.id)))}</ul>
      <h3>{w("demo.pick.customers")}</h3>
      <ul className="dm-people">
        {one({ side: "site" }, w("demo.pick.site"), w("demo.pick.siteSub"), () => void asSite(), "globe")}
        {[...fresh, ...told].map(customer)}
      </ul>
    </Sheet>
  );
}
function StoriesSheet() {
  const w = useDemoWords();
  const { story, eyes } = useStage((s) => s);
  return (
    <Sheet title={w("demo.list.title")} onClose={() => stage.set({ open: null })}>
      <p className="mut">{w("demo.list.sub")}</p>
      <ol className="dm-stories">
        {STORIES.map((s) => {
          const customer = customerOf(s);
          return (
            <li key={s.id}>
              <Icon name={s.icon} size={24} />
              <div className="grow">
                <b>{w(titled(s))}</b>
                <p className="mut">{w(told(s, "shop"))}</p>
                <div className="dm-both">
                  {(["shop", "customer"] as const).map((side) => (
                    <Btn key={side} icon={side === "shop" ? "wrench" : "user-round"} aria-current={story === s.id && sideOf(eyes) === side ? "true" : undefined} aria-label={`${w(titled(s))}: ${side === "shop" ? w("demo.asShop", { name: personOf(s.as).name }) : customer === null ? w("demo.asNobody") : w("demo.asCustomer", { name: customer })}`} onClick={() => void tellStory(s.id, side)}>
                      {side === "shop" ? w("demo.asShop", { name: firstOf(personOf(s.as).name) }) : customer === null ? w("demo.asNobody") : w("demo.asCustomer", { name: firstOf(customer) })}
                    </Btn>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}
export function Sheets() {
  const open = useStage((s) => s.open);
  return open === "who" ? <WhoSheet /> : open === "stories" ? <StoriesSheet /> : null;
}
