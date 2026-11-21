/** Small shared values for the decision form. Kept free of server code so client components can import it. */
export const NOTE_MAX_LENGTH = 2000;

/** What the form shows after the server action ran. */
export type DecisionFormState = {
  status: "idle" | "success" | "error";
  message: string;
  fieldErrors?: { decision?: string; note?: string };
};

export const initialDecisionState: DecisionFormState = { status: "idle", message: "" };
