import { ClientText } from "@/i18n/client-text";

/** The first steps after signing up: the same card as signing up, so it feels like one flow. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <ClientText sections={["onboarding"]}>
      <div className="app-bg flex flex-1 flex-col">
        <div className="band" aria-hidden="true" />
        <div className="flex flex-1 flex-col px-4 py-8 sm:py-14">{children}</div>
      </div>
    </ClientText>
  );
}
