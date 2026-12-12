// The board for /prototypes/three-lanes. You place checkouts onto three lanes.
// Search then merges them by always finishing the lightest lane first.
// Same buyer stays in order only when that buyer has one lane.

export type SaleEvent = {
  user: string;
  item: string;
};

export type Sale = {
  id: string;
  kicker: string;
  title: string;
  setup: string;
  events: SaleEvent[];
};

export type Placed = SaleEvent & { seq: number };

export type Reading = {
  title: string;
  detail: string;
};

export const SALES: Sale[] = [
  {
    id: 'four-buyers',
    kicker: 'Sale 1 of 3',
    title: 'Four buyers, one checkout each',
    setup:
      'Nobody buys twice, so there is no per-buyer order to protect. What you can still get wrong is a lane with nothing to read.',
    events: [
      { user: 'u1', item: 'phone' },
      { user: 'u2', item: 'shoes' },
      { user: 'u3', item: 'charger' },
      { user: 'u4', item: 'cable' },
    ],
  },
  {
    id: 'twice',
    kicker: 'Sale 2 of 3',
    title: 'The same buyer, twice',
    setup:
      'u1 buys a phone, then a case. Those two stay in that order only if they share a lane. The other buyers can land anywhere.',
    events: [
      { user: 'u1', item: 'phone' },
      { user: 'u2', item: 'shoes' },
      { user: 'u1', item: 'case' },
      { user: 'u3', item: 'charger' },
    ],
  },
  {
    id: 'festival',
    kicker: 'Sale 3 of 3',
    title: 'The festival',
    setup:
      'u1 buys three times. Three other buyers buy twice. Keep each buyer on one lane, or even the lanes out. This sale will not give you both.',
    events: [
      { user: 'u1', item: 'phone' },
      { user: 'u2', item: 'shoes' },
      { user: 'u1', item: 'case' },
      { user: 'u3', item: 'charger' },
      { user: 'u2', item: 'socks' },
      { user: 'u4', item: 'cable' },
      { user: 'u3', item: 'adapter' },
      { user: 'u1', item: 'screen' },
      { user: 'u4', item: 'brick' },
    ],
  },
];

export function placeAll(events: SaleEvent[], choices: number[]): Placed[][] {
  const lanes: Placed[][] = [[], [], []];
  const n = Math.min(events.length, choices.length);
  for (let seq = 0; seq < n; seq++) {
    const lane = choices[seq];
    if (lane !== 0 && lane !== 1 && lane !== 2) continue;
    lanes[lane].push({ ...events[seq], seq });
  }
  return lanes;
}

/** One legal merge. The lane with the fewest events left is read next, so a light lane finishes first. Ties go to the lower index. Within a lane, order is placement order. */
export function searchOrder(lanes: Placed[][]): Placed[] {
  const queues = lanes.map((lane) => lane.slice());
  const out: Placed[] = [];
  while (true) {
    let pick = -1;
    for (let i = 0; i < queues.length; i++) {
      if (queues[i].length === 0) continue;
      if (pick === -1 || queues[i].length < queues[pick].length) pick = i;
    }
    if (pick === -1) break;
    const next = queues[pick].shift();
    if (next) out.push(next);
  }
  return out;
}

export function splitUsers(lanes: Placed[][]): string[] {
  const lanesFor = new Map<string, Set<number>>();
  lanes.forEach((lane, index) => {
    for (const event of lane) {
      const set = lanesFor.get(event.user) ?? new Set<number>();
      set.add(index);
      lanesFor.set(event.user, set);
    }
  });
  const names: string[] = [];
  for (const [user, set] of lanesFor) {
    if (set.size > 1) names.push(user);
  }
  return names;
}

export function invertedUsers(order: Placed[]): string[] {
  const lastSeq = new Map<string, number>();
  const bad: string[] = [];
  const seen = new Set<string>();
  for (const event of order) {
    const prev = lastSeq.get(event.user);
    if (prev !== undefined && event.seq < prev && !seen.has(event.user)) {
      seen.add(event.user);
      bad.push(event.user);
    }
    if (prev === undefined || event.seq > prev) lastSeq.set(event.user, event.seq);
  }
  return bad;
}

export function itemLabel(event: SaleEvent): string {
  return `${event.user} ${event.item}`;
}

export function searchNote(order: Placed[]): string {
  if (order.length === 0) return 'Place a checkout to see a merge.';
  const inverted = invertedUsers(order);
  if (inverted.length > 0) {
    const who = nameList(inverted);
    return inverted.length === 1
      ? `${who} came out backwards. A later item printed first.`
      : `${who} came out backwards. A later item of theirs printed first.`;
  }
  const inArrivalOrder = order.every((event, i) => i === 0 || event.seq > order[i - 1].seq);
  if (!inArrivalOrder) return 'Buyers traded places. No single buyer came out backwards.';
  return 'This pass matches checkout order.';
}

export function readingFor(sale: Sale, lanes: Placed[][]): Reading {
  const counts = lanes.map((lane) => lane.length);
  const delta = Math.max(...counts) - Math.min(...counts);
  const split = splitUsers(lanes);
  const order = searchOrder(lanes);
  const inverted = invertedUsers(order);
  const countsText = `${counts[0]}, ${counts[1]}, and ${counts[2]}`;
  const ordered = split.length === 0;
  const earliest = order.find((event) => event.seq === 0);

  if (sale.id === 'four-buyers') {
    if (delta <= 1 && earliest && order[0]?.seq !== 0) {
      return {
        title: 'Order was free. A later checkout still printed first.',
        detail: `Search printed ${itemLabel(order[0])} first. ${itemLabel(earliest)} checked out earlier and sat on a heavier lane. The counts are ${countsText}.`,
      };
    }
    if (delta <= 1) {
      return {
        title: 'Order was free, and this pass kept checkout order too.',
        detail: `The early checkouts landed on the lighter lanes, so they finished first. Put an early buyer on the heavy lane and a later one prints first. The counts are ${countsText}.`,
      };
    }
    return {
      title: 'One lane took more of the sale than it had to.',
      detail: `The counts are ${countsText}. Four checkouts fit as 2, 1, and 1. An empty lane is a consumer with nothing to read.`,
    };
  }

  if (sale.id === 'twice') {
    if (ordered && delta <= 1) {
      const lead = order[0] && order[0].user !== 'u1'
        ? `Search printed ${itemLabel(order[0])} first anyway. Another buyer is allowed to pass u1. The case is not, because it shares the phone's lane.`
        : 'u1 held both checkouts on one lane. The guarantee is the phone, then the case. It is not that u1 beats the other buyers.';
      return {
        title: 'The phone stays ahead of the case.',
        detail: lead,
      };
    }
    if (ordered) {
      return {
        title: 'u1 stayed in order. A lane is carrying less than it could.',
        detail: `The counts are ${countsText}. Same buyer on the same lane is one promise. Even lanes are the other. 2, 1, and 1 keeps both.`,
      };
    }
    if (inverted.includes('u1')) {
      return {
        title: 'The case printed before the phone.',
        detail: "u1 is on two lanes. Search read the case's lane first, and nothing stitches the two files back into checkout order.",
      };
    }
    return {
      title: 'u1 is on two lanes. This pass kept the phone first.',
      detail: 'Put the case on a lighter lane and it prints first. A shared lane is what makes that impossible.',
    };
  }

  if (ordered && delta === 0) {
    return {
      title: 'Every buyer stayed on one lane, and the counts match.',
      detail: `The counts are ${countsText}.`,
    };
  }
  if (ordered && delta <= 2) {
    return {
      title: 'Every buyer stayed on one lane. The lanes cannot be even.',
      detail: `The counts are ${countsText}. u1 has three checkouts and the others have two, so one lane ends up with four. A key on user id makes this choice every time, including the uneven part.`,
    };
  }
  if (ordered) {
    return {
      title: 'Order held, and the lanes are more skewed than they had to be.',
      detail: `The counts are ${countsText}. A buyer with three checkouts can sit alone. The other three can fill the remaining lanes as 4 and 2.`,
    };
  }
  if (delta === 0) {
    const who = nameList(split);
    const verb = split.length === 1 ? 'is' : 'are';
    const flipped = firstFlip(order);
    if (flipped) {
      return {
        title: 'The counts match. A later item printed first.',
        detail: `${flipped} ${who} ${verb} on more than one lane, which is the only way to land on ${countsText} in this sale. No placement keeps every buyer on one lane and also evens the counts.`,
      };
    }
    return {
      title: 'The counts match. This pass did not flip a buyer.',
      detail: `${who} ${verb} on more than one lane, so a later item can still print first on another pass. No placement keeps every buyer on one lane and also lands on ${countsText}.`,
    };
  }
  const who = nameList(split);
  const verb = split.length === 1 ? 'is' : 'are';
  return {
    title: split.length === 1
      ? 'A buyer is split, and the lanes are still uneven.'
      : 'Buyers are split, and the lanes are still uneven.',
    detail: `${who} ${verb} on more than one lane. The counts are ${countsText}. Splitting a buyer did not buy an even sale.`,
  };
}

function firstFlip(order: Placed[]): string | null {
  const last = new Map<string, Placed>();
  for (const event of order) {
    const prev = last.get(event.user);
    if (prev && event.seq < prev.seq) {
      return `${itemLabel(prev)} printed before ${itemLabel(event)}.`;
    }
    if (!prev || event.seq > prev.seq) last.set(event.user, event);
  }
  return null;
}

function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}
