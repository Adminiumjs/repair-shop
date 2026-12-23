/** The app's own page for customers, over the demo's shop. Once something was asked for, the way to the shop's mail about it. Demo build only. */
import "../styles/slot.css";

import { CustomerApp } from "../app/CustomerApp.tsx";
import { Btn } from "../components/ui.tsx";
import { Own, useDemoWords } from "./Bar.tsx";
import { asSite, messagesOf } from "./stage.ts";

export default function Site() {
  const w = useDemoWords();
  const asked = messagesOf({ side: "site" }).length;
  return (
    <>
      {asked === 0 ? null : <Own className="dm-asked"><Btn kind="main" icon="mail" onClick={() => void asSite("mail")}>{w("demo.site.asked")}</Btn></Own>}
      <CustomerApp />
    </>
  );
}
