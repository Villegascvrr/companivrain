// What one piece of the shell can ask another one to open, from anywhere.

// The quick capture, with what is already known filled in. `completes` are the ids of follow-ups that are done when the
// contact is saved.
export type CapturePreset = { company_id: string; person_id?: string; channel?: string; direction?: string; completes?: string[] };
export type CaptureSaved = { company_id: string; completes: string[] };
export const CAPTURE = "brain-capture";
export const CAPTURE_SAVED = "brain-capture-saved";
export const openCapture = (preset?: CapturePreset) => void window.dispatchEvent(new CustomEvent<CapturePreset | undefined>(CAPTURE, { detail: preset }));
export const noteCaptured = (saved: CaptureSaved) => void window.dispatchEvent(new CustomEvent<CaptureSaved>(CAPTURE_SAVED, { detail: saved }));

// Write a message, or the answer to one that came in (`answers` is its id). It is saved as a draft and waits in Messages.
export type MessagePreset = { company_id?: string; person_id?: string; channel?: string; answers?: string };
export const MESSAGE = "brain-message";
export const openMessage = (preset?: MessagePreset) => void window.dispatchEvent(new CustomEvent<MessagePreset | undefined>(MESSAGE, { detail: preset }));

export const PALETTE = "brain-palette";
export const openPalette = () => void window.dispatchEvent(new Event(PALETTE));

// The sidebar, on a phone.
export const MENU = "brain-menu";
export const openMenu = () => void window.dispatchEvent(new Event(MENU));

// A new follow-up. Whoever knows the company cancels the event and opens the form with it.
export const NEW_FOLLOW_UP = "brain-new-follow-up";

// The tour of the app. Without a place it asks first what one wants to see.
export type TourAt = { way: "sell" | "team"; at: number };
export const TOUR = "brain-tour";
export const startTour = (from?: TourAt) => void window.dispatchEvent(new CustomEvent<TourAt | undefined>(TOUR, { detail: from }));

// The screens to write in: a page, its text, and a form of Create. There no letter is a shortcut, wherever the cursor is, because
// the first words can come before the page has opened.
export const writingIn = (view: string, form: string | null) => view === "edit" || view === "raw" || (view === "create" && !!form);
