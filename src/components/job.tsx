/** What a job looks like everywhere: its tag, its state, what is urgent, its steps, its past, its sums, and who does it. */
import { Fragment, type ReactNode } from "react";

import { num, shortName, str, yes, type Row } from "../data/rows.ts";
import { useI18n } from "../i18n/index.tsx";
import { useFormat } from "../i18n/useFormat.tsx";
import { Chip, Icon, Initials, Mono, type IconName, type Tone } from "./ui.tsx";

export type JobState = "received" | "checking" | "waiting_approval" | "waiting_parts" | "to_do" | "in_work" | "ready" | "collected" | "left_behind" | "voided";
export const JOB_STATE: Record<JobState, { icon: IconName; tone: Tone }> = {
  received: { icon: "inbox", tone: "n" },
  checking: { icon: "search", tone: "n" },
  waiting_approval: { icon: "hourglass", tone: "warn" },
  waiting_parts: { icon: "package", tone: "warn" },
  to_do: { icon: "list-checks", tone: "n" },
  in_work: { icon: "wrench", tone: "accent" },
  ready: { icon: "circle-check", tone: "pos" },
  collected: { icon: "handshake", tone: "n" },
  left_behind: { icon: "archive", tone: "danger" },
  voided: { icon: "ban", tone: "n" },
};
const URGENCY = { safety: { icon: "shield-alert", tone: "danger" }, soon: { icon: "clock", tone: "warn" }, notice: { icon: "info", tone: "info" } } as const satisfies Record<string, { icon: IconName; tone: Tone }>;

/** The yellow tag that hangs on the item: a job's number, or a drop-off's. */
export const Tag = ({ no, big = false }: { no: string; big?: boolean }) => (
  <bdi dir="ltr" className={big ? "tag lg" : "tag"}>
    {no}
  </bdi>
);
export function StateChip({ state }: { state: JobState }) {
  const { t } = useI18n();
  return (
    <Chip tone={JOB_STATE[state].tone} icon={JOB_STATE[state].icon}>
      {t(`job.state.${state}`)}
    </Chip>
  );
}
export function UrgencyChip({ urgency }: { urgency: keyof typeof URGENCY }) {
  const { t } = useI18n();
  return (
    <Chip tone={URGENCY[urgency].tone} icon={URGENCY[urgency].icon}>
      {t(`job.urgency.${urgency}`)}
    </Chip>
  );
}

/** Where somebody is on the way through a few pages. */
export function StepBar({ steps, at }: { steps: readonly string[]; at: number }) {
  const { t } = useI18n();
  return (
    <ol className="steps" aria-label={t("common.steps")}>
      {steps.map((step, i) => (
        <li key={step} aria-current={i === at ? "step" : undefined}>
          {i < at ? <Icon name="check" size={17} /> : <Mono>{i + 1}</Mono>} {step}
        </li>
      ))}
    </ol>
  );
}

export interface Moment {
  key: string;
  icon: IconName;
  when: ReactNode;
  what: ReactNode;
}
export const Timeline = ({ moments }: { moments: readonly Moment[] }) => (
  <ol className="past">
    {moments.map((m) => (
      <li key={m.key}>
        <span className="dot-line">
          <span>
            <Icon name={m.icon} size={15} />
          </span>
        </span>
        <div>
          <span className="sm sub">{m.when}</span>
          <br />
          {m.what}
        </div>
      </li>
    ))}
  </ol>
);

/** An amount in the shop's currency. */
export function Money({ of }: { of: unknown }) {
  const f = useFormat();
  return <Mono>{f.money(num(of) ?? 0)}</Mono>;
}
/** Net, tax and total as the row has them: a sum is worked out once, by Adminium. */
/** What lines at one rate come to: an invoice says its VAT for each. */
export interface RateSum { rate: number; net: number; tax: number }
export function SumBox({ row, rate, rates = [], label }: { row: Row; rate?: number | undefined; rates?: readonly RateSum[]; label?: string }) {
  const { t } = useI18n();
  const f = useFormat();
  return (
    <dl className="sum">
      <dt>{t("money.net")}</dt>
      <dd>
        <Money of={row["net"]} />
      </dd>
      {rates.length > 1 ? (
        rates.map((r) => (
          <Fragment key={r.rate}>
            <dt>{t("money.taxOn", { rate: r.rate, x: f.money(r.net) })}</dt>
            <dd>
              <Money of={r.tax} />
            </dd>
          </Fragment>
        ))
      ) : (
        <>
          <dt>{rate === undefined ? t("money.taxAll") : t("money.tax", { rate })}</dt>
          <dd>
            <Money of={row["tax"]} />
          </dd>
        </>
      )}
      <dt className="all">{label ?? t("money.total")}</dt>
      <dd className="all">
        <Money of={row["total"]} />
      </dd>
    </dl>
  );
}

/** Whoever stands at a shared tablet says who they are: one press on their face. */
/** Who stands here. `counter`: only those marked as working there, and whoever is picked already; all of them while nobody is marked. */
export function Faces({ team, value, onPick, counter = false }: { team: readonly Row[]; value: string | null; onPick: (id: string) => void; counter?: boolean }) {
  const { t } = useI18n();
  const active = team.filter((p) => yes(p["active"]));
  const marked = counter && active.some((p) => yes(p["at_counter"]));
  return (
    <fieldset>
      <legend className="lbl">{t("staff.who")}</legend>
      <div className="faces">
        {active.filter((p) => !marked || yes(p["at_counter"]) || String(p["id"]) === value).map((p) => {
          const id = String(p["id"]);
          const name = str(p["name"]) ?? "";
          return (
            <button key={id} type="button" className={id === value ? "btn on" : "btn"} aria-pressed={id === value} onClick={() => onPick(id)}>
              <Initials name={name} size={34} />
              <span>{name.split(" ")[0]}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
/** A customer as the shop's lists say them. */
export const Short = ({ name }: { name: unknown }) => <bdi>{shortName(str(name) ?? "")}</bdi>;
