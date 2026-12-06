"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/modules/identity/session";
import { createCalendarFeed, revokeCalendarFeed } from "./feed";

/** Makes a new feed link; it is shown once, on the account page. */
export async function createCalendarFeedAction() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const token = await createCalendarFeed(user.id);
  redirect(`/account?feed=${token}`);
}

export async function revokeCalendarFeedAction() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  await revokeCalendarFeed(user.id);
  redirect("/account");
}
