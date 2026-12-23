/** The kinds of item the shop repairs: which are in use, and one of them with all that hangs on it. */
import type { ScreenProps } from "../../app/staffScreens.ts";
import { hrefOf } from "../../app/address.ts";
import { iconOf } from "../../components/icons.ts";
import { Loading, NotRead } from "../../components/States.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Btn, Card, Empty, Go, Icon } from "../../components/ui.tsx";
import { wordsIn, yes } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { KIND_SEEDS } from "../../kinds/seeds.ts";
import { Page } from "../../staff/Frame.tsx";
import { countOf, leaveKind, readKinds, setActive, takeUpKind, type KindRow } from "../../staff/ports/setup.ts";
import { changed, goStaff, tell } from "../../staff/state.ts";
import { KindPage } from "./KindPage.tsx";
import { useShop, Wrong } from "./parts.tsx";


function List({ port, kinds }: { port: ScreenProps["port"]; kinds: readonly KindRow[] }) {
  const { t, locale, list } = useI18n();
  const saving = useSaving();
  const nameOf = (k: KindRow) => wordsIn(k.row["name"], locale);
  const live = (rows: KindRow["questions"]) => rows.filter((r) => yes(r["active"])).length;
  const act = (work: () => Promise<unknown>, said: string) => void saving.run(async () => {
    await work();
    changed();
    tell(said);
  });
  const inUse = kinds.filter((k) => k.active);
  const out = kinds.filter((k) => !k.active);
  const more = KIND_SEEDS.filter((s) => !kinds.some((k) => k.key === s.key));
  return (
    <Page className="su" title={t("setup.kinds.title")} sub={t("setup.kinds.sub")} onBack={() => goStaff("setup", "overview")}>
      <Wrong saving={saving} />
      <Card title={t("setup.kinds.inUse")}>
        {inUse.length === 0 ? <Empty>{t("setup.kinds.none")}</Empty> : (
          <ul className="su-ways">
            {inUse.map((k) => (
              <li key={k.id} className="row">
                <Go href={hrefOf("kinds", k.id)} onGo={() => goStaff("kinds", k.id)} className="grow">
                  <Icon name={iconOf(k.row["icon"])} size={30} className="su-glyph" />
                  <span className="grow"><b>{nameOf(k)}</b><span className="hint">{list([t("setup.count.questions", { n: live(k.questions) }), t("setup.count.checks", { n: k.lists.reduce((n, l) => n + live(l.items), 0) }), t("setup.count.packages", { n: live(k.packages) })])}</span></span>
                  <Icon name="chevron-right" />
                </Go>
                <Btn kind="quiet" icon="eye-off" disabled={saving.busy} aria-label={t("setup.kinds.outOf", { n: nameOf(k) })} onClick={() => act(() => leaveKind(port, k.id), t("setup.kinds.isOut", { n: nameOf(k) }))}>{t("setup.kinds.out")}</Btn>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {out.length === 0 ? null : (
        <Card title={t("setup.kinds.notInUse")} sub={t("setup.kinds.notInUseSub")}>
          <ul className="su-list">
            {out.map((k) => (
              <li key={k.id}>
                <Icon name={iconOf(k.row["icon"])} size={30} className="su-glyph" />
                <b className="grow">{nameOf(k)}</b>
                <Btn icon="undo-2" disabled={saving.busy} aria-label={t("setup.kinds.backOf", { n: nameOf(k) })} onClick={() => act(() => setActive(port, "kinds", k.id, true), t("setup.kinds.isIn", { n: nameOf(k) }))}>{t("setup.kinds.back")}</Btn>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {more.length === 0 ? null : (
        <Card title={t("setup.kinds.more")} sub={t("setup.kinds.moreSub")}>
          <ul className="su-list">
            {more.map((s) => {
              const name = wordsIn(s.name, locale);
              const { asked, packages } = countOf(s);
              return (
                <li key={s.key}>
                  <Icon name={iconOf(s.icon)} size={30} className="su-glyph" />
                  <span className="grow"><b>{name}</b><span className="hint">{t("setup.count.asked", { n: asked })} · {t("setup.count.packages", { n: packages })}</span></span>
                  <Btn icon="plus" disabled={saving.busy} aria-label={t("setup.kinds.addOf", { n: name })} onClick={() => act(() => takeUpKind(port, s), t("setup.kinds.isIn", { n: name }))}>{t("setup.kinds.add")}</Btn>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </Page>
  );
}

export default function Kinds({ port, rest }: ScreenProps) {
  const { t } = useI18n();
  const read = useShop(() => readKinds(port));
  const back = () => (rest === null ? goStaff("setup", "overview") : goStaff("kinds"));
  if (read.status !== "ready") return <Page className="su" title={t("setup.kinds.title")} onBack={back}>{read.status === "loading" ? <Loading /> : <NotRead error={read.error} onRetry={read.reload} />}</Page>;
  if (rest === null) return <List port={port} kinds={read.value} />;
  const kind = read.value.find((k) => k.id === rest);
  if (kind === undefined) return <Page className="su" title={t("setup.kinds.title")} onBack={back}><Empty act={<Btn onClick={back}>{t("setup.kinds.all")}</Btn>}>{t("setup.kinds.gone")}</Empty></Page>;
  return <KindPage port={port} kind={kind} />;
}
