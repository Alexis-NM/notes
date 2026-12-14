import type { Metadata } from "next";
import Link from "next/link";
import { Label } from "@/components/Label";
import { Forget } from "./Forget";
import { LoginForm } from "./LoginForm";
import styles from "./page.module.scss";

export const metadata: Metadata = { title: "Connexion" };

export default function LoginPage() {
  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <h1 className={styles.title}>
          <Label className={styles.tape}>Notes</Label>
          <span>.ondes.dev</span>
        </h1>
        <p className={styles.lead}>Accédez à vos notes.</p>
        {/* The code field only when logging in asks for one (read at build). */}
        <LoginForm twoFactor={Boolean(process.env.SITE_TOTP_SECRET)} />
        <Forget />
        <Link className={styles.back} href="/" prefetch={false}>
          Écrire sur la page blanche
        </Link>
      </div>
    </main>
  );
}
