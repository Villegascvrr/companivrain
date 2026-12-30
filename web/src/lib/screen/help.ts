import { config } from "../brain/config";

// Every word of help of the app, in one place. A new page adds its entry here, with its address after #/app/, and it gets
// its "?", its questions for the agent and its line in Help. Write for somebody who has never seen a CRM.

// What is on the screen, so that a question for the agent can name it.
export type Here = { name?: string; path?: string };
// `t` is what the person reads on the button, `p` what the agent gets.
export type Ask = { t: string; p: string };
export type PageText = {
  t: string;
  what: string; // what this page is
  do: string; // what one does here
  file: string; // where it is written
  ask?: (h: Here) => Ask[];
};

const it = (h: Here) => h.name || "this company";
const file = (h: Here) => h.path || "this file";

// The sentence that saves filling in the CRM by hand.
const TELL = "Something happened with a customer. I am going to tell you in my words, or paste a screenshot, an email or a photo. Use the skill take-in: note who it was and what was said, move the deal, close the reminders that are done and open the next one. Tell me in one line what moved, and ask me only what you cannot know.";

export const PAGES: Record<string, PageText> = {
  "": {
    t: "Today",
    what: "Your day on one page: what is late, what is for today, your deals and what needs an answer.",
    do: "Start at the top left. A click on a number goes through those things one by one. Tick what is done.",
    file: "Nothing is written here. It is worked out from crm/ and meetings/.",
    ask: () => [
      { t: "Prepare my day", p: "Use the skill daily. Prepare my day: what is late, what is for today, what came in, and the one message or call that is worth doing first. Send nothing." },
      { t: "Tell it what happened", p: TELL },
    ],
  },
  todo: {
    t: "To do",
    what: "Everything that somebody has promised to do, each with a day and an owner. Here each one is called a follow-up.",
    do: "Tick what is done, move the day of what is not, and add what is missing with \"New follow-up\".",
    file: "crm/follow-ups.csv, one row for each.",
    ask: () => [
      { t: "Go through what is late with me", p: "Look at my open follow-ups in crm/follow-ups.csv that are overdue. Go through them with me one by one, the oldest first, and tell me for each one whether to do it, move it or drop it, and why. Change nothing until I say so." },
      { t: "Write the messages these need", p: "Look at my follow-ups for today and the overdue ones. For those that need a message, write it with the skill outreach and leave it as a draft. Send nothing." },
    ],
  },
  queue: {
    t: "One by one",
    what: "The same follow-ups and messages, one after another, so you do not have to choose which one to open.",
    do: "Do it and mark it as done, or give it another day. The keys are at the bottom of the page.",
    file: "crm/.",
  },
  pipeline: {
    t: "Pipeline",
    what: "Every sale that is open, from the first contact to yes or no. Each one is a deal, and each column is a stage. Customers who renew, or partners, can have a pipeline of their own.",
    do: "Drag a deal when they have done what the line under the stage says. Open it to change the next step, the value or who decides.",
    file: "crm/deals.csv. The pipelines and their stages are in brain.json, and you change them in Settings.",
    ask: () => [
      { t: "Review the deals with me", p: "Use the skill pipeline. Review every open deal with its evidence, separate what the customer said from what we assume, and propose one move for each. Move nothing until I say so." },
      { t: "Tell it what happened", p: TELL },
      { t: "Which ones are going cold?", p: "Which open deals are going cold and why? Look at the last contact with each one and at whose move it is. For the three most important, propose what I could do today." },
    ],
  },
  campaigns: {
    t: "Campaigns",
    what: "First messages to a list of companies that do not know you, each one with its reason to write.",
    do: "Start one, open it to read and approve its texts, and keep the list of who must not be written to.",
    file: "campaigns/, a folder for each one. Who must not be written to is in crm/do-not-contact.csv.",
    ask: () => [{ t: "Start a campaign", p: "Use the skill campaign. I want to write to companies that do not know us. Ask me who they are, what we want from them and how many a day, find a reason to write to each one, and leave the texts ready for me to approve. Send nothing." }],
  },
  campaign: {
    t: "A campaign",
    what: "One list of companies, the texts for each one and what came of it.",
    do: "Approve or change each text before it goes out. Send it from your own mail, say that it went out, and note what they answer.",
    file: "campaigns/, in the folder of this campaign: README.md, queue.csv, messages/ and sent.csv, with what each person got.",
    ask: (h) => [
      { t: "Check the texts before I approve them", p: `Use the skill campaign on ${h.path ?? "this campaign"}. Check the queue, have the texts that wait for a yes read as the customer would, and tell me which ones to change and why. Approve nothing for me.` },
      { t: "What have we learned from it?", p: `Use the skill campaign on ${h.path ?? "this campaign"}. Tell me what the answers say so far, how sure we can be with these numbers, and what to change in the next texts.` },
      { t: "Find who to write to", p: `Use the skill campaign on ${h.path ?? "this campaign"}. Look first in the CRM and then outside for companies that fit its page. For each one give me a reason to write that is true only for them, with where it comes from. Add them as proposed and approve nothing.` },
      { t: "Write the texts with me", p: `Use the skill campaign on ${h.path ?? "this campaign"}. Read its page and playbooks/outreach.md, propose the first message and the second one, show them to me with a real row, and save them when I say so.` },
    ],
  },
  companies: {
    t: "Companies",
    what: "Every company you know: customers, possible customers, partners and suppliers.",
    do: "Press space on a row to look at it, or open it to see its whole story. \"New company\" adds one.",
    file: "crm/companies.csv, one row for each.",
    ask: () => [
      { t: "Add a company for me", p: "Use the skill prospect. I am going to tell you the name of a company. Check that it is not in the CRM already, look for who they are and who works there, and add it with where each fact comes from." },
      { t: "Bring my old list of customers", p: "Use the skill import with prompts/12-crm-or-spreadsheet.md. I have a list of customers in another place. Look at it first, tell me what is repeated and what is missing, and add nothing until I say yes." },
    ],
  },
  market: {
    t: "Who we sell to",
    what: "What a good customer is, how the market is divided, what we do not know yet and where to look for more.",
    do: "Start with who to ask next. Change the profile when a customer proves it wrong, and say why.",
    file: "playbooks/market.json has the profile and the segments. crm/facts.csv says where each thing we know comes from.",
    ask: () => [
      { t: "Make the profile with me", p: "Use the skill market. Look at who bought, who left and who said no, with their numbers. Tell me if there are too few to conclude. Then propose what a good customer is, one condition at a time, and write nothing until I say yes." },
      { t: "Find the ones we do not have", p: "Use the skill market to see which segment we have hardly touched, and the skill prospect to look for ten companies like our best customers, in free places first. Say where each one comes from. Show me the list before you add it." },
      { t: "Fill in what is missing", p: "Use the skill enrich. See what is missing about the companies that matter most, look for it in order from free to paid, and write down where each fact comes from and what you did not find. Spend nothing without asking me." },
    ],
  },
  company: {
    t: "The page of a company",
    what: "All that the brain knows of one company: its deal, its people, every contact, what is pending and the files that name it.",
    do: "Read it before you talk to them. Afterwards press \"Note a call or message\".",
    file: "Rows of crm/companies.csv, people.csv, deals.csv and interactions.csv, and the files that name it.",
    ask: (h) => [
      { t: "Tell me where we are with them", p: `Where are we with ${it(h)}? Read everything the brain has about them. Tell me in five lines what they want, what they have said, what we have promised and what I should do next.` },
      { t: "Write them a message", p: `Use the skill outreach to write to ${it(h)}. Read the last contacts first and ask me what I want from the message. Leave it as a draft and send nothing.` },
      { t: "Prepare a meeting with them", p: `Use the skill prepare. I have a meeting with ${it(h)}. Tell me first what we know and what we could gain, and wait for my yes before writing the goal and the questions.` },
      { t: "Work out what it is worth to them", p: `Use the skill value for ${it(h)}. Work out in money what changes for them, with only the figures that they have said, and tell me which one to ask about first. If they have said none, stop and give me the question.` },
    ],
  },
  people: {
    t: "People",
    what: "The people who work in those companies, with how to reach them and how well you know each other.",
    do: "Look for somebody, see when you last spoke, and open their company.",
    file: "crm/people.csv, one row for each.",
    ask: () => [{ t: "Add people from cards or a photo", p: "Use the skill field. I am going to give you business cards, screenshots or notes. Add each person to the CRM with their company, check that they are not there already, and leave a reply ready for each one. Send nothing." }],
  },
  contacts: {
    t: "Contacts",
    what: "Every call, message, meeting and visit, the newest first.",
    do: "Look for what was said and when. \"Note a call or message\" adds one.",
    file: "crm/interactions.csv, one row for each.",
    ask: () => [{ t: "Tell it what happened", p: TELL }, { t: "Note what is only in my mail", p: "Look at my mail of the last two weeks, if it is connected. Tell me which conversations with customers are not in crm/interactions.csv, and note the ones I say yes to, one sentence each and never the whole text." }],
  },
  messages: {
    t: "Messages",
    what: "What is written and has not gone out yet, and what came in and nobody has answered.",
    do: "Read a draft, copy it, send it from your mail or your phone, and press that it went out. The app sends nothing by itself.",
    file: "crm/interactions.csv, the rows with \"draft\". The rules of your messages are in playbooks/guard.json.",
    ask: () => [
      { t: "Answer what came in", p: "Look at the messages that came in and nobody has answered. Write an answer for each one with the skill outreach, in the language they used, and leave them as drafts. Send nothing." },
      { t: "Improve the drafts", p: "Read the drafts that wait to be sent as the customer would. Tell me what you would change in each one and why, and change it when I say yes. Send nothing." },
    ],
  },
  gtm: {
    t: "Go to market",
    what: "The whole way from who you sell to, to the customer who brings another: what is ready, what is missing, if the goal can be reached, the bets and the numbers.",
    do: "Look first at what is missing, and copy the words for it. Open a number to see what it hides.",
    file: "goals.md, playbooks/plan.md and playbooks/positioning.md. The rest is counted from crm/ and money/, and nothing is written here.",
    ask: () => [
      { t: "What should we do first?", p: "Run python3 scripts/gtm.py and python3 scripts/gtm.py goal. Tell me in plain words if we can reach the goal, which step that is missing would change most, and the first thing to do about it this week." },
      { t: "Make the plan of the quarter with me", p: "Use the skill plan. Who goes first, two channels, and the bets, each one with what would prove it wrong and when we stop. Ask me one thing at a time." },
      { t: "Find the words for each one who buys", p: "Use the skill position. Begin with what our customers have said, and leave the proof of each sentence next to it. Where there is no proof, say so." },
    ],
  },
  numbers: {
    t: "Numbers",
    what: "How much you talk to customers, how many answer and where the deals get stuck.",
    do: "Choose the period at the top. With few companies a percentage says little, and the page says so.",
    file: "Nothing is written here. It is worked out from crm/.",
    ask: () => [{ t: "Explain these numbers to me", p: "Read the numbers of the last 30 days from the CRM. Tell me in plain words what is going well, what is not and how sure we can be. Finish with one thing to try this week." }],
  },
  ways: {
    t: "Ways of working",
    what: "How things are done here: what somebody changed, their words, the reason and what it replaced. The agent of each person says it when they are about to do that thing.",
    do: "Say \"from now on\" to the agent in the middle of anything, and it changes every place where the old way is written. Here you can read them, answer the ones that wait for your yes, and change one by hand.",
    file: "playbooks/ways.csv, one row for each. Who has met each one is in playbooks/ways-seen.csv.",
    ask: () => [
      { t: "Change how something is done", p: "I am going to tell you something that we do in another way from now on. Use the skill correct: say in one line what you understood and what it reaches, change every place where the old way is written, and tell me what already went out with the old one." },
      { t: "Why do we do it like this?", p: "I am going to name something that we do. Look in playbooks/ways.csv, decisions.md and the playbooks, and tell me who decided it, when, with what words and how it was done before." },
      { t: "Is anything still in the old way?", p: "Run python3 scripts/ways.py check. Tell me where an old way is still written, which ones do not fit together and which ones nobody has needed for a long time. Propose what to do with each one, and do not choose between two people." },
    ],
  },
  learnings: {
    t: "Learnings",
    what: "What does not add up in the tables, what the numbers say, the mistakes not to repeat and the decisions.",
    do: "Answer what waits under \"To decide\", also the changes that the agent proposes. It remembers each no with its reason. Read the decisions before you discuss the same thing again.",
    file: "context/lessons.md and decisions.md. What we propose to change in how we sell comes from playbooks/changes.md. Your answers go to crm/proposals.csv.",
    ask: () => [
      { t: "Write down something we learned", p: "Something went wrong and I do not want it to happen again. I am going to tell you what happened and what it cost. Use the skill correct: write the lesson in context/lessons.md, and a check if it can be measured." },
      { t: "Look back at a deal we lost", p: "Use the skill win-loss on the last deal that we lost. Tell me what we would do differently and where that should be written." },
      { t: "Tell me what works", p: "Use the skill what-works. Count which first contacts go on and where deals stop, tell me what is too few to know, and propose two changes at most. Change nothing until I say yes." },
    ],
  },
  money: {
    t: "Money",
    what: "What the company spends, its subscriptions, and what somebody paid from their own pocket and has to get back.",
    do: "Send a photo of the receipt when you pay, and the agent writes the expense and answers in Receipts. Or add the expense yourself. \"To review\" says which receipts are missing and what renews soon.",
    file: "money/expenses.csv, money/subscriptions.csv and money/inbox.csv. The photos are in files/.",
    ask: () => [
      { t: "Note a receipt", p: "Use the skill expense. I am going to give you a receipt, a photo or a sentence about something I paid. Work out who paid and the category, and write it down." },
      { t: "Write down the receipts that wait", p: "Use the skill expense for each receipt in python3 scripts/receipts.py list. Write its expense, answer whoever sent it, and ask what you cannot read." },
      { t: "Find what I forgot", p: "Use the skill expense to look for old expenses that nobody wrote down, in my mail if it is connected and in the trips and fairs that the brain knows. Show me the list before you add anything." },
    ],
  },
  documents: {
    t: "Documents",
    what: "What is written in sentences: what you sell, to whom, the prices, how you work and what you have learned.",
    do: "Open one to read it, and press Edit to change it. The agent reads the same pages before it answers.",
    file: "context/, playbooks/ and notes/, one Markdown file for each.",
    ask: () => [
      { t: "Put them in order with me", p: "Use the skill page. Look at the pages in notes/ and propose which ones to rename, move or archive, from where to where and why, in a list. Two pages about the same thing, say which one should stay. Move nothing until I say yes." },
      { t: "Interview me about the company", p: "Follow prompts/01-interview.md. Interview me about the company, one question at a time, and write each answer in its file. What I do not know stays as unknown." },
      { t: "Bring what I have elsewhere", p: "Use the skill import. I have files, a wiki, a folder or an export of another AI tool. Ask me where they are, tell me what is worth bringing, and copy nothing until I say yes." },
    ],
  },
  doc: {
    t: "A document",
    what: "One page of the brain. Everybody in the team reads this same page, and so does the agent.",
    do: "Press Edit to change it. Tick a box, or make it a follow-up with an owner and a day. Select some words to correct them. The three dots rename it, move it or archive it, and no link breaks.",
    file: "The path is in the address of this page.",
    ask: (h) => [
      { t: "What is out of date here?", p: `Read ${file(h)} and compare it with the rest of the brain. Tell me what is out of date, missing or said differently in another file, with where you saw it. Change nothing until I say so.` },
      { t: "Summarise it for me", p: `Read ${file(h)} and tell me in five lines what matters in it and what I have to do about it.` },
      { t: "Write it in another language too", p: `Write ${file(h)} in another language too. Ask me which one. Put it next to the original with the two letters of the language before .md, such as name.fr.md, with the same headings, order and tables. Do not translate names, ids or file paths. The app shows a switch between both.` },
    ],
  },
  table: {
    t: "A table of your own",
    what: "Rows and columns that your company made. The same rows can be seen as a table, a board or a calendar.",
    do: "Write a name in the last line to add a row. Press a cell to change it. The three dots change the columns.",
    file: "tables/, one CSV for each. The columns are described in brain.json.",
    ask: (h) => [
      { t: "Fill it with what I have", p: `Use the skill table with ${file(h)}. I am going to give you rows, from a file, a photo or my own words. Show me how you read the first three before you write, and tell me at the end how many went in and which did not.` },
      { t: "What stands out here?", p: `Read ${file(h)} and what the brain knows about the companies and people in it. Tell me what is late, what is missing and what does not fit, with the row. Change nothing until I say so.` },
    ],
  },
  edit: {
    t: "Editing a document",
    what: "The document, open to write in.",
    do: "Write. It is saved by itself. Type \"/\" for headings, boxes, pictures and tables, and \"@\" to link a company, a person or another page, or to make a new one. Paste or drop a picture. The six dots on the left move a block.",
    file: "The path is at the top.",
  },
  raw: { t: "Editing as text", what: "The file exactly as it is stored.", do: "Change it and save. If a table would break, it says so before saving.", file: "The path is at the top." },
  meetings: {
    t: "Meetings",
    what: "Meetings to come, with what to ask, and past ones with what was said.",
    do: "Prepare one before you go. When you come back, write or paste the notes in the same document. Or record it, and the agent makes the notes.",
    file: "meetings/, one document for each, with its day in the name.",
    ask: () => [
      { t: "Turn my notes into a record", p: "Use the skill meeting. I am going to paste the notes, the transcript or the voice memo of a meeting. Write the record, and update the CRM, the follow-ups and the decisions that it changes." },
      { t: "Prepare my next meeting", p: "Use the skill prepare for my next meeting. Tell me first what we know and what we could gain, and wait for my yes before writing the goal and the questions." },
    ],
  },
  record: {
    t: "Record a call",
    what: "It records a call or a meeting, or takes a recording that you have, and turns it into text with who said what.",
    do: "Say who it is with, tell everybody that you record, and press Record. If the call was prepared, its questions are there to tick. Then choose how it becomes text, say who each voice is, and save.",
    file: "The text goes to archive/, with a row in crm/interactions.csv and one in crm/follow-ups.csv. The sound stays in this browser and never enters the brain.",
    ask: () => [
      { t: "Turn a recording into text on my computer", p: "I have a recording of a call on this computer. Turn it into text here with python3 scripts/tools/transcribe.py, and ask me where the file is. If the tool is not installed, tell me what it needs and wait for my yes. Then tell me who you think each voice is, and use the skill meeting. Do not copy the recording into the repository." },
      { t: "Make the notes of the calls that have none", p: "Run python3 scripts/recordings.py pending and make the notes of each recorded call with the skill meeting, one by one. If one is in another language, write its translation first, next to it. Keep the exact words of the customer for each price, date and promise." },
    ],
  },
  said: {
    t: "Everything that was said",
    what: "Each turn of the recorded calls, each line of the notes and each contact, in order and with its day.",
    do: "Look for a word to find when somebody said it. The minute goes to that place of the call. Choose a company to read only what was said with them.",
    file: "Nothing is written here. It is read from archive/, meetings/ and crm/interactions.csv.",
    ask: () => [
      { t: "What do customers repeat?", p: "Run python3 scripts/recordings.py asked and group what customers ask and say against us. Tell me in how many companies each thing came up, with their words, and what is missing in playbooks/objections.md and playbooks/answers.md. Change nothing until I say yes." },
      { t: "When did they say it?", p: "I want to know when a customer said something. Ask me what it was and who, and look with python3 scripts/recordings.py said. Give me the day, the minute and the exact words." },
    ],
  },
  meeting: {
    t: "Meeting mode",
    what: "The preparation of a meeting, to have in front of you while you talk.",
    do: "Tick each question of the preparation when they answer it. Select a sentence to mark it or to write a note next to it. Whoever opens this same page sees it in a few seconds. The document itself does not change.",
    file: "The marks travel in a temporary branch of your repository, called live/ and the name of the document, and the last one to leave deletes it. This browser keeps them for 12 hours. \"Add to the notes\" or \"Copy for the agent\" takes them out of here.",
  },
  graph: {
    t: "Graph",
    what: "A picture of everything the brain knows. Each customer is a small group with its people, deals and calls around it, and what the company knows is in the middle. Each kind of thing has its own shape and colour, and a line joins two things when a file says it.",
    do: "Drag to turn it. Click a thing to read what it touches and in which file that is written, and click it twice to open it. \"Path to\" shows what joins it to another thing. The legend hides and shows each kind of thing and of link, and the bar at the bottom goes back to what you knew on another day.",
    file: "Nothing is written here. It is drawn from every file.",
  },
  search: {
    t: "Search",
    what: "It looks for words inside every document and every row.",
    do: "Type a question or a couple of words. To go to a company or a page by its name, Ctrl K is faster.",
    file: "It reads all the files.",
    ask: () => [{ t: "Ask it as a question", p: "I am looking for something in this brain. I will tell you what in my words. Search all the files, answer me, and say in which file you found it. If it is not written anywhere, say so." }],
  },
  create: { t: "Create", what: "Everything new starts here.", do: "Choose what it is. Each form says what is missing before you can save.", file: "Each kind says where it goes." },
  comments: {
    t: "Corrections",
    what: "What somebody has marked as wrong or missing, with \"Correct or clarify\".",
    do: "See which ones are open. The agent changes the file that each one is about, and closes it.",
    file: "comments.csv, one row for each.",
    ask: () => [{ t: "Apply the open ones", p: "Read the open rows of comments.csv. For each one, correct the file that it is about and what depends on it, and close the row saying what you changed. If one is not clear, ask me." }],
  },
  routines: {
    t: "Routines",
    what: "What the agent does by itself at a fixed hour, such as noting the mail each morning. Also the agents and the skills it uses.",
    do: "Look at \"To look at\" first. Each run writes one line that says what it left.",
    file: "routines/routines.json, and one line for each run in routines/routine-log.csv.",
    ask: () => [
      { t: "Schedule them for me", p: "Use the skill rebuild. Look at routines/routines.json and tell me which tasks make sense for a company like ours. Schedule only the ones I say yes to, and check that the first run works." },
      { t: "Find out why one failed", p: "Read routines/routine-log.csv for the last seven days. Tell me which runs failed or left nothing, why, and what to change. Change nothing until I say so." },
    ],
  },
  changes: { t: "Changes", what: "What you have saved since you opened the app.", do: "Look at the difference, and undo what you did not want.", file: "Git keeps every version of every file." },
  "not-saved": { t: "Not saved", what: "Documents that somebody else changed at the same time as you.", do: "Copy your text from here into the new version.", file: "Your text is only in this browser until you do." },
  tools: {
    t: "Tools",
    what: "What helps your agent, such as reading a website or a PDF, where it all runs, and what each setting does.",
    do: "Look at what is missing first, and copy the command. The app only knows what the last check wrote.",
    file: "settings/tools.json, settings/environment.json and .claude/settings.json.",
    ask: () => [
      { t: "Set up what we need", p: "Use prompts/04-choose-your-tools.md. Look at settings/tools.json and settings/environment.json, run python3 scripts/environment.py check, and tell me in plain words which tools make sense for what we do, what each one costs and what is missing. Install only the ones I say yes to." },
    ],
  },
  settings: {
    t: "Settings",
    what: "What makes this brain yours: the company, the people, the pipelines and their stages, the lists and your own fields.",
    do: "Rename, add, reorder or remove. Before you save, it says what is going to change. It changes for everybody.",
    file: "brain.json, and the rows that have to follow.",
    ask: () => [{ t: "Help me choose the stages", p: "Read playbooks/pipelines.md, the pipelines in brain.json and our deals. Ask me how one of our sales really goes, step by step, and propose the stages that fit, with what the buyer did to get to each one and what it needs before a deal can enter. If renewals or partners go another way, propose a pipeline for them. Change nothing until I say yes." }],
  },
  help: { t: "Help", what: "What each page and each word means.", do: "Take the tour, or look for a word.", file: "The long version is in docs/guide.md." },
};
export const pageText = (view: string): PageText | undefined => PAGES[view];

// ---------- Words ----------
export const WORDS: { w: string; means: string }[] = [
  { w: "Brain", means: "A folder of text files with what the company knows. This app shows it, and your agent reads and writes the same files." },
  { w: "Agent", means: "Claude Code, opened on the folder of your brain. You talk to it in plain words, and it writes in the same files that you see here." },
  { w: "Repository", means: "The folder of the brain on GitHub, where every version of every file is kept." },
  { w: "Transcript", means: "What was said in a call, word for word, with who said it. It is kept as it came, in the folder archive/, and the notes are made from it." },
  { w: "Row", means: "One line of a table. A company is a row, and so is a call. Each one has a number, such as C0003, so that files can point to it." },
  { w: "CRM", means: "The tables of your companies, people, contacts and deals. They are files in the folder crm/." },
  { w: "Company", means: "Anybody you deal with: a customer, somebody who could be one, a partner or a supplier." },
  { w: "Contact", means: "One call, message, meeting or visit. It is not a person. Those are in People." },
  { w: "Deal", means: "Something that one company may buy from you. It has a stage, a next step and, sooner or later, a value." },
  { w: "Pipeline", means: "One way of selling, with its own stages. New customers go one way, renewals another, and partners another. Their numbers are never added up." },
  { w: "Stage", means: "How far a deal has got. Each one says what the buyer did to get there. The names are yours and you change them in Settings." },
  { w: "Our move, their move", means: "Who has to do the next thing. \"Our move\" means that they wait for us." },
  { w: "In play", means: "Companies with something going on: an open deal, something to do, or contact in the last weeks. The rest are in \"All\"." },
  { w: "Next step", means: "The one thing that has to happen for a deal to go on, with its day. A deal without one goes cold and nobody notices." },
  { w: "Follow-up", means: "Something that somebody has promised to do, with a day and an owner." },
  { w: "Waiting", means: "A follow-up that depends on them. It comes back on its day, so you can remind them." },
  { w: "Quiet", means: "A deal where nobody has said anything for more than {quiet} days." },
  { w: "Fit", means: "How much a company looks like your best customers. A is the closest, C the least. What each letter means for you is in Companies, Who we sell to." },
  { w: "Draft", means: "A message that is written and has not gone out. The app sends nothing. You send it and say so, or Claude Code sends an email after your yes, if you chose that in Settings." },
  { w: "Campaign", means: "First messages to a list of companies that do not know you, approved one by one." },
  { w: "Routine", means: "Something that the agent does by itself at a fixed hour." },
  { w: "Skill", means: "The written way of doing one kind of work, such as preparing a meeting. The agent follows it." },
  { w: "Lesson", means: "A mistake that cost something, and the rule that stops it from happening again." },
  { w: "Correct or clarify", means: "A note that you leave where you see something wrong. The agent corrects the file and closes the note." },
];
export const wordsOf = () => WORDS.map((x) => ({ ...x, means: x.means.replace("{quiet}", String(config().quiet_days)) }));

// Where a question for the agent is pasted. The same line everywhere.
export const PASTE = "Paste it in Claude Code, opened on the folder of your brain.";
// The first thing to ask, when nothing is filled in.
export const GUIDE_ME = "Use the skill start-here of this repository. I want to fill this brain with what we already know, and I am new to this. First look at what is already written here, and at notes/start-here.md if it exists, so that we go on from where we were. Then ask me what I have and where, one question at a time. Do not copy, connect or write anything about the company until you have shown me the list and the order you propose, and I have said yes. If I have nothing to import, interview me.";
