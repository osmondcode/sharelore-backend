/** The learning formats every lesson can be taught in. */
export const FORMATS = ["visual", "story", "read", "quiz", "practice"] as const;
export type Format = (typeof FORMATS)[number];

export type ReadSection = { heading: string; body: string };

export type VisualStep = {
  label: string;
  value?: string;
  note?: string;
  tone?: "neutral" | "good" | "bad";
};

/**
 * flow    → steps shown one after another with arrows
 * compare → two columns side by side (steps split by `side`)
 * bars    → horizontal bars sized by `amount`
 */
export type Visual =
  | { kind: "flow"; title: string; steps: VisualStep[] }
  | {
      kind: "compare";
      title: string;
      left: { title: string; steps: VisualStep[] };
      right: { title: string; steps: VisualStep[] };
    }
  | {
      kind: "bars";
      title: string;
      unit: string;
      bars: { label: string; amount: number; tone?: VisualStep["tone"]; note?: string }[];
    };

export type StoryScene = { caption: string; big?: string; sub?: string };

export type QuizQuestion = {
  question: string;
  options: string[];
  answer: number;
  explanation: string;
};

export type PracticeTask = {
  prompt: string;
  /** Which part of practice mode the task points to */
  focus: "convert" | "buy" | "advance" | "portfolio";
  symbol?: string;
};

export type LessonContent = {
  read: ReadSection[];
  visual: Visual;
  story: { videoUrl: string | null; scenes: StoryScene[] };
  quiz: QuizQuestion[];
  practice: PracticeTask;
};

export type LessonSeed = {
  slug: string;
  order: number;
  title: string;
  summary: string;
  minutes: number;
  level: "beginner" | "intermediate";
  content: LessonContent;
};
