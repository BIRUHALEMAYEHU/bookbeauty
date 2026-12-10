import { ClientText } from "@/i18n/client-text";

/** Sign up, log in and passwords: one card on the wash, under the woven band. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <ClientText sections={["auth"]}>
      <div className="app-bg flex flex-1 flex-col">
        <div className="band" aria-hidden="true" />
        <div className="flex flex-1 flex-col px-4 py-8 sm:py-14">{children}</div>
      </div>
    </ClientText>
  );
}
