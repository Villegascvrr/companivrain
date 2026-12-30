// Everything that the public pages say by hand about the company of the example. The name and what it does come from
// brain.json, the conversations from sessions.json and the rest from the tables. If the example changes, change this file.
export const EXAMPLE = {
  /** The story of the front page is the first conversation of sessions.json. */
  call: {
    company: "C0001",
    deal: "D0001",
    from: "2026-10-12", // the graph fills from this day on
    long: "five months",
    reads: [
      ["Maeve and the open deal", ["P0001", "C0001", "D0001"]],
      ["The visit in January", ["meetings/2027-01-27-carrow-grill-visit.md"]],
      ["What was decided on prices", ["decisions.md", "playbooks/pricing.md"]],
      ["How many ribs Tom has on the hook", ["notes/2027-03-10-stock-and-lead-times.md"]],
    ] as [string, string[]][],
    // The page of the customer: what it said that morning, and what the call leaves in it
    page: [
      ["The deal", "Six a week, €10,920", "Eight a week, €14,560"],
      ["Next step", "Call Maeve about the quote, today", "A new quote for eight, on Thursday 18 March"],
      ["Who decides", "Maeve, we think", "Maeve and her brother Declan, who does the money"],
      ["Last contact", "WhatsApp, 10 March", "Call with Manolo, today"],
      ["For Tom", "Nothing", "Does the box hold in a winter storm? For tomorrow"],
    ] as [string, string, string][],
    // the deal in the pipeline after it
    value: 14560,
    next: "Send a new quote for eight a week",
    date: "2027-03-18",
    // What each file is, and the two things that the agent says before he writes the quote. The words come from the
    // conversation, and `quote` has to be in that file as it is. web/tests/context.test.ts looks.
    files: {
      "crm/interactions.csv": "The call",
      "crm/people.csv": "The people",
      "crm/deals.csv": "The deal",
      "crm/follow-ups.csv": "Things to do",
      "notes/2027-03-10-stock-and-lead-times.md": "The count of the meat",
      "STATE.md": "The page that everybody reads first",
    } as Record<string, string>,
    warnings: [
      { name: "We are two ribs short.", text: "Twelve arrive on 30 March, and with eight a week for her we need fourteen in all. A rib takes five weeks to age, so do not promise a date yet.", file: "notes/2027-03-10-stock-and-lead-times.md", quote: "Without Kerbrat we need the 12 that arrive on 30 March, all of them.", when: "Tom, on Friday, when it was six a week" },
      { name: "The storm has a story.", text: "One of our boxes was lost on the road on 5 January, because of a clip on the lid. Since then every box has buckled straps. Tell her, because she may know it already.", file: "decisions.md", quote: "Box 12 fell off the van on the way to Kilmorran in the storm of 5 January because the clip opened.", when: "Tom, on 11 January, about another customer" },
    ],
  },
  /** The same question with the folder and without it. Each `quote` has to be in its file as it is. */
  ask: {
    question: "Maeve is about to ring me. What did we offer her, and until when?",
    without: "I don't have anything about Maeve. Who is she, which company is she from, and what did you send her?",
    again: "Carrow Grill, in Ireland. Six a week, I think. The email was last week, let me look for it",
    answer: "Six chuletones a week, 10,920 for the year. The quote went out on 9 March and it is good until 30 March. You were going to ring her today, after eleven.",
    read: [
      { name: "Maeve Tierney, Carrow Grill", file: "crm/people.csv", quote: "P0001,Maeve Tierney,,C0001" },
      { name: "The quote of 9 March", file: "crm/interactions.csv", quote: "Quote for six chuletones a week. 210 a week, 10,920 for the year. First box five weeks after the yes. Valid until 30 March." },
      { name: "Her WhatsApp of 10 March", file: "crm/interactions.csv", quote: "Ring me Tuesday after eleven." },
    ],
  },
  /** One line of a campaign, from the reason to the yes. `right` has to be in the reason of that row. */
  message: {
    folder: "campaigns/2027-03-08-spring-menus",
    row: "Q0047",
    text: "irish-west-1",
    kind: ["Restaurants", "With a grill, west of Ireland"],
    wrong: "17",
    right: "14",
    after: "full nights last winter",
    marked: "14 nights",
    source: "The booking page of the restaurant",
    note: "The sceptic counted the page again. It is 14.",
  },
  /** One sentence that changes how something is done: the conversation `ways` of sessions.json. The lines come from there. */
  way: {
    was: "21 days",
    now: "15 days",
    // what each file is, for somebody who has never opened the folder. In this order
    places: {
      "playbooks/pricing.md": "The price page",
      "playbooks/objections.md": "What we answer to \"I will talk about it at home\"",
      "playbooks/answers.md": "The answers we give in forms",
      "context/lessons.md": "Mistakes we made once",
      "routines/routines.json": "The review of the deals that runs every Monday",
      "crm/follow-ups.csv": "What Tom has to do on 12 April",
      "playbooks/guard.json": "The check that stops a message",
    } as Record<string, string>,
    sent: "Three quotes had already gone out with 21 days. They stay as they are, and Manolo gets their names.",
  },
  /** The customer in the pictures of the app */
  customer: "C0005",
  /** The conversation that "Use it together" goes to at its end. The rest of that page comes from together.json. */
  together: { watch: "clash" },
  /** For each conversation: who the names are, and where in the app it happens. */
  watch: {
    call: { who: "Manolo sells chuletones, thick rib steaks on the bone. Maeve has a restaurant in Ireland, Carrow Grill, and a quote for six a week. Tom ages the meat.", href: "company/C0001", go: "Open Carrow Grill in the example" },
    discount: { who: "Manolo sells. Yann has two restaurants in Brittany, Maison Kerbrat, and wants ten chuletones a week.", href: "company/C0002", go: "Open Kerbrat in the example" },
    names: { who: "Manolo sells. Two of his customers in Brittany are called Marie.", href: "company/C0003", go: "Open the right Marie in the example" },
    correction: { who: "Manolo sells and Tom runs the ageing room. Filipa and Cathal have restaurants they write to.", href: "doc/playbooks/outreach.md", go: "Open these rules in the example" },
    ways: { who: "Manolo sells and decides the prices. Tom runs the ageing room, and has a tasting of his own with Gwenn. Each one works in Claude Code on his computer.", href: "ways", go: "See how things are done in the example" },
    risk: { who: "Tom runs the ageing room. Uxia was the first customer, and two of her chuletones went out with the wrong label.", href: "company/C0005", go: "Open Uxia's company in the example" },
    clash: { who: "Manolo and Tom, each at his computer. Uxia and Sabela are customers.", href: "contacts", go: "Open the calls in the example" },
  } as Record<string, { who: string; href: string; go: string }>,
};
