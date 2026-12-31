/** The customers: found by name, phone or mail; and one of them with their items and their jobs. */
import { useEffect, useMemo, useState } from "react";

import { StateChip, Tag, type JobState } from "../../components/job.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Choose, Empty, Icon, SelectField, TextField, Tick } from "../../components/ui.tsx";
import { byId, str, yes } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { LANGUAGES, NATIVE } from "../../i18n/locale.ts";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { findPeople, isMail, isPhone, personOf, tooShort, withHistory, type Channel, type Hit, type StaffPort } from "../../staff/ports/counter.ts";
import { changed, goStaff, staff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { Failed, ItemPicture, paintIn, shortMonth, useSaving } from "./parts.tsx";
import { begin } from "./start.ts";
import { countriesIn } from "../setup/sections.ts";

export default function People({ port, rest }: ScreenProps) {
  return rest === null ? <All port={port} /> : <One port={port} id={rest} />;
}
function All({ port }: { port: StaffPort }) {
  const { t, locale } = useI18n();
  const f = useFormat();
  // What was looked for on the page that finds jobs is looked for here too.
  const [text, setText] = useState(() => staff.get().find);
  const [asked, setAsked] = useState(text.trim());
  useEffect(() => {
    const id = setTimeout(() => setAsked(text.trim()), 180);
    return () => clearTimeout(id);
  }, [text]);
  const read = useAsync(async () => (asked.length > 1 ? findPeople(port, asked, 50) : withHistory(port, await port.rows("people", { order: "id.desc", limit: 20 }))), [port, asked]);
  return (
    <Page title={t("counter.people.title")} actions={<Btn icon="user-plus" onClick={() => goStaff("dropoff")}>{t("counter.today.newDropOff")}</Btn>}>
      <div className="c-column">
        <TextField type="search" label={t("counter.who.find")} value={text} autoFocus onChange={(e) => setText(e.target.value)} />
        {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "loading" ? <Loading /> : read.value.length === 0 ? <Empty>{asked === "" ? t("counter.people.noneYet") : t("counter.who.none", { x: asked })}</Empty> : (
          <Card title={asked.length > 1 ? undefined : t("counter.people.latest")}>
            <ul className="c-lines">
              {read.value.map((h) => (
                <li key={String(h.person["id"])}>
                  <button type="button" className="c-hit" onClick={() => goStaff("people", String(h.person["id"]))}>
                    <span><b className="who"><bdi>{str(h.person["name"])}</bdi></b><span className="mut">{str(h.person["street"]) ?? str(h.person["phone"]) ?? str(h.person["email"])}</span></span>
                    <span>{h.item === null ? null : <span>{str(h.item["public_name"])}</span>}{h.last === null ? null : <span className="sm mut">{t("counter.lastHere", { d: shortMonth(locale, f.dayOf(h.last)) })}</span>}</span>
                    <span className="mut n">{t("counter.jobs", { n: h.jobs })}</span>
                    <Icon name="chevron-right" size={22} />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </Page>
  );
}

function One({ port, id }: { port: StaffPort; id: string }) {
  const { t } = useI18n();
  const version = useStaff((s) => s.version);
  const read = useAsync(async () => {
    const row = await port.row("people", id);
    if (row === null) return null;
    const [[hit], jobs, kinds] = await Promise.all([withHistory(port, [row]), port.rows("jobs", { where: [{ column: "person_id", op: "eq", value: id }], order: "id.desc", limit: 50 }), port.rows("kinds")]);
    return { hit: hit!, jobs, kinds: byId(kinds) };
  }, [port, id, version]);
  const f = useFormat();
  const back = () => goStaff("people");
  if (read.status === "error") return <Page title={t("counter.people.one")} onBack={back}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={t("counter.people.one")} onBack={back}><Loading /></Page>;
  if (read.value === null) return <Page title={t("counter.people.one")} onBack={back}><Empty>{t("refused.gone")}</Empty></Page>;
  const { hit, jobs, kinds } = read.value;
  const icon = (kind: unknown) => str(kinds.get(String(kind))?.["icon"]) ?? undefined;
  return (
    <Page title={<bdi>{str(hit.person["name"])}</bdi>} onBack={back} actions={<Btn kind="main" icon="plus" onClick={() => begin(port, personOf(hit.person, hit.jobs))}>{t("counter.today.newDropOff")}</Btn>}>
      <div className="c-two side">
        <div className="col">
          <Card title={t("counter.people.jobs")}>
            {jobs.length === 0 ? <p className="mut">{t("counter.people.noJobs")}</p> : (
              <ul className="c-lines">
                {jobs.map((j) => (
                  <li key={String(j["id"])}>
                    <button type="button" className="c-row c-found" onClick={() => goStaff("job", String(j["id"]))}>
                      <Tag no={String(j["number"])} />
                      <span className="grow"><b>{str(j["public_title"])}</b><span className="mut">{f.date(String(j["received_at"]))}</span></span>
                      <StateChip state={j["state"] as JobState} />
                      <Icon name="chevron-right" size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={t("counter.items.title")}>
            {hit.items.length === 0 ? <p className="mut">{t("counter.item.noneYet")}</p> : (
              <ul className="c-lines">
                {hit.items.map((i) => (
                  <li key={String(i["id"])}>
                    <button type="button" className="c-row c-found" onClick={() => goStaff("items", String(i["id"]))}>
                      <ItemPicture src={port.fileUrl(i["photo"])} icon={icon(i["kind_id"])} colour={str(i["colour"]) ?? paintIn(t, i["public_name"])} w={66} h={50} />
                      <b className="grow">{str(i["public_name"])}</b>
                      <Icon name="chevron-right" size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Contact key={version} port={port} hit={hit} />
      </div>
    </Page>
  );
}
function Contact({ port, hit }: { port: StaffPort; hit: Hit }) {
  const { t, locale } = useI18n();
  const countries = useMemo(() => countriesIn(locale), [locale]);
  const texts = useStaff((s) => s.texts);
  const p = hit.person;
  const start = { name: str(p["name"]) ?? "", phone: str(p["phone"]) ?? "", email: str(p["email"]) ?? "", street: str(p["street"]) ?? "", zip: str(p["zip"]) ?? "", city: str(p["city"]) ?? "", country: str(p["country"]) ?? "", language: str(p["language"]) ?? "", channel: (str(p["channel"]) ?? "mail") as Channel, text_ok: yes(p["text_ok"]), note: str(p["note"]) ?? "" };
  const [form, setForm] = useState(start);
  const [tried, setTried] = useState(false);
  const saving = useSaving();
  const patch = Object.fromEntries(Object.entries(form).filter(([k, v]) => v !== start[k as keyof typeof start]).map(([k, v]) => [k, typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v]));
  const bad = { name: form.name.trim() === "", phone: form.phone !== "" && (!isPhone(form.phone) || tooShort(form.phone)), email: form.email !== "" && !isMail(form.email) };
  const text = (key: "phone" | "email" | "street" | "zip" | "city" | "name" | "note", label: string, error?: string) => <TextField label={label} value={form[key]} autoComplete="off" error={tried ? error : undefined} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />;
  const save = () => {
    if (bad.name || bad.phone || bad.email) return setTried(true);
    void saving.run(async () => {
      await port.update("people", String(p["id"]), patch);
      tell(t("counter.people.saved"));
      changed();
    });
  };
  return (
    <Card title={t("counter.people.contact")}>
      <form className="col c-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {text("name", t("counter.new.name"), bad.name ? t("refused.required") : undefined)}
        {text("phone", t("counter.phone"), bad.phone ? t("counter.new.short") : undefined)}
        {text("email", t("counter.mailAddress"), bad.email ? t("counter.new.badMail") : undefined)}
        {text("street", t("counter.people.street"))}
        <div className="c-pair">{text("zip", t("counter.people.zip"))}{text("city", t("counter.people.city"))}</div>
        <SelectField label={t("counter.people.country")} value={form.country} options={[{ value: "", label: "–" }, ...countries]} onChange={(e) => setForm({ ...form, country: e.target.value })} />
        <SelectField label={t("counter.new.language")} value={form.language} options={[{ value: "", label: "–" }, ...LANGUAGES.map((l) => ({ value: l as string, label: NATIVE[l] }))]} onChange={(e) => setForm({ ...form, language: e.target.value })} />
        {texts || form.channel !== "mail" ? <Choose<Channel> label={t("counter.new.how")} value={form.channel} onPick={(channel) => setForm({ ...form, channel })} list={[{ value: "mail", label: t("counter.mail") }, { value: "text", label: t("counter.text") }, { value: "both", label: t("counter.both") }]} /> : null}
        {texts ? null : <p className="sm mut">{t("counter.new.noTexts")}</p>}
        <Tick on={form.text_ok} onChange={(text_ok) => setForm({ ...form, text_ok })} label={t("counter.people.textOk")} sub={t("counter.new.ask")} />
        {text("note", t("counter.people.note"))}
        <Failed saving={saving} />
        <Btn type="submit" kind="main" busy={saving.busy} disabled={Object.keys(patch).length === 0}>{t("common.save")}</Btn>
      </form>
    </Card>
  );
}
