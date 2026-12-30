import { whatStays } from "../github/session";
import { config, memberName } from "../brain/config";
import type { Crm } from "../crm/crm";
import { isOpenDeal, money, total } from "../crm/deals";
import { jobsOf } from "../crm/pending";
import { companyName, ofCompany } from "../tables/lookup";
import { today } from "../text/dates";

// The tour. Whoever takes it says first what they came to see, and each way is a few stops: a real screen with one thing in
// light, and a sentence with the figures of this brain. If that thing is not there, because the brain is empty, the next one of
// the list takes its place.
export type Stop = { t: string; d: string; href: string; at: string; phone?: string; keys?: string };
export type Way = "sell" | "team";
export type Tour = { t: string; d: string; ways: Record<Way, { t: string; d: string; stops: Stop[] }> };

// The company with most to see: an open deal and the most contacts.
const bestCompany = (crm: Crm) => {
  const n = (id: string) => ofCompany(crm.interactions, id).length;
  return [...new Set(crm.deals.filter(isOpenDeal).map((d) => d.company_id))].sort((a, b) => n(b) - n(a))[0] ?? crm.companies[0]?.company_id;
};
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

export const tourOf = (crm: Crm, me: string, stays = whatStays(null)): Tour => {
  const { example, company } = config();
  const best = bestCompany(crm);
  const name = best ? companyName(crm, best) : "";
  const contacts = best ? ofCompany(crm.interactions, best).length : 0;
  const deals = crm.deals.filter(isOpenDeal);
  const { late, today: now } = jobsOf(crm, me, today());
  const young = crm.interactions.length === 0;
  return {
    t: example ? `Inside ${company}` : "Inside your brain",
    d: example ? `This is how it looks when a company uses it every day. You are ${memberName(me)}. ${stays}` : `What your company knows, in plain files that you and your agent share. It grows with what you tell it. ${stays}`,
    ways: {
      sell: {
        t: "How it sells",
        d: "The day, a customer, the deals, a campaign and what goes out",
        stops: [
          { t: young ? "Begin with this list" : "Your day is ready when you open it", d: young ? "It ticks itself as you go. Later you find here, every morning, what is late, what is for today and what needs an answer." : `${late ? `${many(late, "thing")} of yours ${late === 1 ? "is" : "are"} late and ${now} ${now === 1 ? "is" : "are"} for today.` : `${many(now, "thing")} of yours ${now === 1 ? "is" : "are"} for today.`} Nobody made this list by hand. It comes from what was said in calls and messages.`, href: "#/app", at: ".stats, .start-here, .ph" },
          { t: best ? `Everything about ${name}` : "Each customer has a page", d: best ? `The people, the deal, what is pending and ${many(contacts, "call or message", "calls and messages")}, in one place. You read it before you call, and the agent reads it before it writes.` : "Its people, every call and message, and what is pending. Your first one appears here.", href: best ? `#/app/company/${best}` : "#/app/companies", at: best ? "main .page" : ".blank, .ph", phone: ".ph-record, .blank, .ph" },
          { t: "A deal moves when they do something", d: `${deals.length ? `${many(deals.length, "open deal")}, worth ${money(total(deals))}. ` : ""}Under each stage it says what the customer has to have done to be there. The names of the stages are yours to change.`, href: "#/app/pipeline", at: ".deal-board .column, .deal-table, .deal-list, .blank, .ph" },
          { t: "Many people, one reason for each", d: "A campaign is a list where each person has a reason to be written to, with the page where it was found. You approve each text, and it stops by itself if too many bounce or say no.", href: "#/app/campaigns", at: ".cp-card, .blank, .ph" },
          { t: "Nothing goes out without you", d: "The agent leaves its messages here, checked against your rules. You read, change and send them from your own mail. If you want, Claude Code can send an email after your yes.", href: "#/app/messages", at: ".ms-approve, .tabs, .ph" },
        ],
      },
      team: {
        t: "How the team and the agent work",
        d: "Telling it, the rules, the jobs that run alone and how it all joins up",
        stops: [
          { t: "Tell it what happened", d: "This is the one habit that keeps it alive. In Claude Code you say it as you would to a colleague, or paste a screenshot, and the deal, the dates and the people change. This button does the same by hand.", keys: "The key is C.", href: "#/app", at: ".note-btn", phone: ".mtab-new" },
          { t: "Say once how you want it done", d: "\"From now on, do it like this.\" It is written with your words and the reason, the places that said the opposite change too, and the agent of everybody hears it when it is about to do that work.", href: "#/app/ways", at: ".way.live, .way, .blank, .ph" },
          { t: "Some work runs with nobody there", d: `Reading the mail, getting the campaign ready, reviewing the deals. ${example ? "Each run says what it did, and what failed or came late is here at the top." : "None of them runs until you schedule it, and then each run says here what it did."}`, href: "#/app/routines", at: ".lrn-alerts, .table-wrap, .ph" },
          { t: "And everything joins up", d: "Each dot is a customer, a call, a decision or a page, and each line is written in a file. Click one to see what it touches, and drag to turn it.", href: "#/app/graph", at: ".gr-box, .ph" },
        ],
      },
    },
  };
};
/** Where one goes when it ends. */
export const tourEnd = (hasSite: boolean) => (config().example ? { say: "Now touch it yourself, or make one for your company.", t: hasSite ? "Make yours" : "Connect yours", href: hasSite ? "#/yours" : "#/app/connect", d: "Yours starts empty, with your name, your stages and your team." } : { say: "Now it is your turn.", t: "Begin with the list", href: "#/app", d: "The first steps, in Today. Each one ticks itself." });
