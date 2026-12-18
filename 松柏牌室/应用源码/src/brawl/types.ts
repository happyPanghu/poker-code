export type BrawlTier = "silver" | "gold" | "prismatic";
export type BrawlCategory = "skill" | "squid";

export type BrawlCardDef = {
  id: string;
  name: string;
  short: string;
  desc: string;
  tier: BrawlTier;
  category: BrawlCategory;
  kind: "active" | "passive";
  durationHands: number;
  maxUses: number;
  streets: string[];
  needsTarget: boolean;
  needsChoice?: "red_black";
};

export type BrawlMyCard = BrawlCardDef & {
  remainingHands: number;
  remainingUses: number;
  usedThisHand: boolean;
  canCast: boolean;
};

export type BrawlSeatInfo = {
  card: {
    id: string;
    name: string;
    short: string;
    tier: BrawlTier;
    category: BrawlCategory;
    kind: "active" | "passive";
    remainingHands: number;
    remainingUses: number;
  } | null;
  lossStreak: number;
  squidThreshold: number;
  penalty: "open_card" | "fast_clock" | "bomb_boom" | null;
  bombCountdown: number | null;
  silenced: boolean;
};

export type BrawlDraft = {
  round: number;
  until: number;
  offers: BrawlCardDef[];
  picked: string | null;
  total: number;
  pickedCount: number;
};

export type BrawlEvent = {
  id: string;
  kind: "draft" | "draft_done" | "skill" | "squid" | "recover";
  text: string;
  at: number;
};

export type BrawlState = {
  nextDraftIn: number;
  draft: BrawlDraft | null;
  myCard: BrawlMyCard | null;
  seats: Record<string, BrawlSeatInfo>;
  suitPeeks: Record<string, string>;
  events: BrawlEvent[];
};
