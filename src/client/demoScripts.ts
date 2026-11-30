import type { Trade } from "@/shared/types";

export interface DemoStep {
  title: string;
  memberId: string;
  memberLabel: string;
  utterance: string;
  note: string;
}

export const DEMO_JOURNEYS: Record<Trade, { workshopId: string; title: string; steps: DemoStep[] }> = {
  tailoring: {
    workshopId: "ws-tailoring",
    title: "Tailoring — Sri Murugan Tailors (Tamil / English)",
    steps: [
      {
        title: "1. Leader creates kurta order (bare measurements)",
        memberId: "mem-murugan",
        memberLabel: "Murugan (Leader)",
        utterance: "New kurta for Kavitha, 38 chest, 42 length, ready by Thursday. Give cutting to Ramesh and stitching to Imran.",
        note: "Bare numbers trigger the unit clarification question.",
      },
      {
        title: "2. Leader clarifies unit (inches)",
        memberId: "mem-murugan",
        memberLabel: "Murugan (Leader)",
        utterance: "inches",
        note: "Karigan shows a draft Job Card and reads back before saving.",
      },
      {
        title: "3. Leader confirms in Tamil",
        memberId: "mem-murugan",
        memberLabel: "Murugan (Leader)",
        utterance: "aamaa",
        note: "Order and tasks are now saved to SQLite.",
      },
      {
        title: "4. Worker asks for next task in Tamil",
        memberId: "mem-ramesh",
        memberLabel: "Ramesh (Worker)",
        utterance: "Enakku adutha velai enna?",
        note: "Reads back Ramesh's open tasks with measurements.",
      },
      {
        title: "5. Worker reports cutting done",
        memberId: "mem-ramesh",
        memberLabel: "Ramesh (Worker)",
        utterance: "Meera's kurta cutting mudinjidhu",
        note: "Drafts the status update for confirmation.",
      },
      {
        title: "6. Worker confirms update",
        memberId: "mem-ramesh",
        memberLabel: "Ramesh (Worker)",
        utterance: "aamaa",
        note: "Task marked Completed and order status updated.",
      },
      {
        title: "7. Leader asks for weekly summary",
        memberId: "mem-murugan",
        memberLabel: "Murugan (Leader)",
        utterance: "Give me the weekly summary",
        note: "Deterministic SQLite counts and per-worker breakdown.",
      },
    ],
  },
  carpentry: {
    workshopId: "ws-carpentry",
    title: "Carpentry — Kumar Wood Works (Kannada / Tanglish)",
    steps: [
      {
        title: "1. Leader creates code-mixed teak table order",
        memberId: "mem-venkatesh",
        memberLabel: "Venkatesh (Leader)",
        utterance: "Ravi oda table-ku teak wood use panni Friday delivery",
        note: "Code-mixed Tanglish/English order creation.",
      },
      {
        title: "2. Leader confirms order in Kannada",
        memberId: "mem-venkatesh",
        memberLabel: "Venkatesh (Leader)",
        utterance: "houdu",
        note: "Saved to SQLite.",
      },
      {
        title: "3. Worker checks tasks in Kannada",
        memberId: "mem-kumar",
        memberLabel: "Kumar (Worker)",
        utterance: "Nanage ivattu yenu kelasa ide?",
        note: "Lists Kumar's assigned carpentry jobs.",
      },
      {
        title: "4. Worker reports dining table cutting done",
        memberId: "mem-kumar",
        memberLabel: "Kumar (Worker)",
        utterance: "The dining table cutting is complete. Polishing is still pending.",
        note: "Multi-clause progress update.",
      },
      {
        title: "5. Worker confirms progress",
        memberId: "mem-kumar",
        memberLabel: "Kumar (Worker)",
        utterance: "yes",
        note: "Task updated in SQLite.",
      },
      {
        title: "6. Leader checks weekly summary",
        memberId: "mem-venkatesh",
        memberLabel: "Venkatesh (Leader)",
        utterance: "Give me the weekly summary",
        note: "Highlights the overdue wardrobe and active tables.",
      },
    ],
  },
  painting: {
    workshopId: "ws-painting",
    title: "Painting — Rangoli Painters (Hindi / English)",
    steps: [
      {
        title: "1. Leader assigns painting to Meena's team",
        memberId: "mem-sunil",
        memberLabel: "Sunil (Leader)",
        utterance: "Assign the first-floor painting to Meena's team for tomorrow.",
        note: "Resolves team assignment and drafts confirmation.",
      },
      {
        title: "2. Leader confirms in Hindi",
        memberId: "mem-sunil",
        memberLabel: "Sunil (Leader)",
        utterance: "haan",
        note: "Task assigned to Meena's team.",
      },
      {
        title: "3. Team member checks work in Hindi",
        memberId: "mem-meena",
        memberLabel: "Meena (Worker)",
        utterance: "Mera aaj kya kaam hai?",
        note: "Includes team-assigned tasks.",
      },
      {
        title: "4. Leader checks weekly summary",
        memberId: "mem-sunil",
        memberLabel: "Sunil (Leader)",
        utterance: "Give me the weekly summary",
        note: "Summary card with team breakdown.",
      },
    ],
  },
  masonry: {
    workshopId: "ws-masonry",
    title: "Masonry — Shakti Constructions (Telugu / English)",
    steps: [
      {
        title: "1. Leader creates compound wall order",
        memberId: "mem-raju",
        memberLabel: "Raju (Leader)",
        utterance: "New compound wall for Reddy, 30 ft length, 6 ft height, red brick, due Friday. Assign brickwork to Masons team.",
        note: "Creates order with team assignment.",
      },
      {
        title: "2. Leader confirms in Telugu",
        memberId: "mem-raju",
        memberLabel: "Raju (Leader)",
        utterance: "avunu",
        note: "Order saved.",
      },
      {
        title: "3. Worker checks tasks in Telugu",
        memberId: "mem-srinu",
        memberLabel: "Srinu (Worker)",
        utterance: "Naaku eroju emi pani undi?",
        note: "Shows both direct and Masons team tasks.",
      },
    ],
  },
  decoration: {
    workshopId: "ws-decoration",
    title: "Decoration — Utsav Decorators (Malayalam / English)",
    steps: [
      {
        title: "1. Leader creates wedding stage order",
        memberId: "mem-thomas",
        memberLabel: "Thomas (Leader)",
        utterance: "New wedding stage for Nair, 20 ft width, jasmine, due Friday. Give floral to Anjali and lighting to Faisal.",
        note: "Multi-stage event order.",
      },
      {
        title: "2. Leader confirms in Malayalam",
        memberId: "mem-thomas",
        memberLabel: "Thomas (Leader)",
        utterance: "athe",
        note: "Order saved.",
      },
      {
        title: "3. Worker checks tasks in Malayalam",
        memberId: "mem-anjali",
        memberLabel: "Anjali (Worker)",
        utterance: "Enikku innu entha joli?",
        note: "Lists Anjali's floral décor tasks.",
      },
    ],
  },
};
