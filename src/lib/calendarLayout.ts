import { EventOccurrence } from '../types';
import { addDays, endOfDay, startOfDay, toLocalDateInputValue } from './datetime';

export interface WeekEventSegment {
  segmentKey: string;
  event: EventOccurrence['event'];
  occurrence: EventOccurrence;
  startCol: number; // 0..numCols-1
  endCol: number;   // 0..numCols-1 (inclusive)
  continuesLeft: boolean;
  continuesRight: boolean;
  lane: number;
}

export interface WeekRowLayout {
  weekKeys: string[];
  segments: WeekEventSegment[];
  visibleSegments: WeekEventSegment[];
  overflowByCol: number[];
  totalByCol: number[];
}

function getValidSortedSelectedDates(event: EventOccurrence['event']): string[] {
  if (
    event.recurrence !== 'none' ||
    !Array.isArray(event.selectedDates) ||
    event.selectedDates.length === 0
  ) {
    return [];
  }
  return Array.from(
    new Set(event.selectedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  ).sort();
}

/**
 * Computes contiguous horizontal event bar segments for a single week row
 * (or 1..7 day strip) and packs overlapping segments into non-overlapping lanes.
 *
 * Continuity rules:
 * - Events with `selectedDates` (non-recurring) are grouped strictly by stable `event.id`
 *   across consecutive dates. Non-consecutive selected dates stay separate segments.
 * - Multi-day range events (`start`..`end`) and recurring instances are rendered per
 *   occurrence across their own covered day span.
 * - Distinct events are never merged even if they share the same title and color.
 * - Segments crossing week or month boundaries set `continuesLeft` / `continuesRight`
 *   so rendered bars can join seamlessly with flat edges.
 */
export function buildWeekRowLayout(
  weekDays: Date[],
  occurrences: EventOccurrence[],
  maxVisibleLanes = 3
): WeekRowLayout {
  const numCols = weekDays.length;
  const weekKeys = weekDays.map((d) => toLocalDateInputValue(d));
  const overflowByCol = Array<number>(numCols).fill(0);
  const totalByCol = Array<number>(numCols).fill(0);

  if (numCols === 0 || occurrences.length === 0) {
    return {
      weekKeys,
      segments: [],
      visibleSegments: [],
      overflowByCol,
      totalByCol,
    };
  }

  const weekStart = startOfDay(weekDays[0]);
  const weekEnd = endOfDay(weekDays[numCols - 1]);
  const weekStartMs = weekStart.getTime();
  const weekEndMs = weekEnd.getTime();
  const prevDayKey = toLocalDateInputValue(addDays(weekStart, -1));
  const nextDayKey = toLocalDateInputValue(addDays(weekDays[numCols - 1], 1));

  const keyToCol = new Map<string, number>();
  for (let c = 0; c < numCols; c++) {
    keyToCol.set(weekKeys[c], c);
  }

  const rawSegments: Omit<WeekEventSegment, 'lane'>[] = [];
  const handledSelectedDateEvents = new Set<string>();

  for (const occ of occurrences) {
    const selectedDates = getValidSortedSelectedDates(occ.event);

    if (selectedDates.length > 0) {
      // Group strictly by stable event.id (never merge distinct events)
      const groupKey = `${occ.event.isNationalEvent ? 'nat' : 'usr'}:${occ.event.id}`;
      if (handledSelectedDateEvents.has(groupKey)) continue;
      handledSelectedDateEvents.add(groupKey);

      const dateSet = new Set(selectedDates);
      // Walk through this week's columns to find contiguous runs belonging to this event
      let col = 0;
      while (col < numCols) {
        if (!dateSet.has(weekKeys[col])) {
          col++;
          continue;
        }
        const runStart = col;
        while (col + 1 < numCols && dateSet.has(weekKeys[col + 1])) {
          col++;
        }
        const runEnd = col;
        const continuesLeft = runStart === 0 && dateSet.has(prevDayKey);
        const continuesRight = runEnd === numCols - 1 && dateSet.has(nextDayKey);

        rawSegments.push({
          segmentKey: `${groupKey}_${weekKeys[runStart]}_${weekKeys[runEnd]}`,
          event: occ.event,
          occurrence: occ,
          startCol: runStart,
          endCol: runEnd,
          continuesLeft,
          continuesRight,
        });
        col++;
      }
      continue;
    }

    // Standard single-day, multi-day (`start`..`end`), or recurring occurrence
    const occStartMs = occ.start.getTime();
    const occEndMs = occ.end.getTime();
    if (occEndMs < weekStartMs || occStartMs > weekEndMs) continue;

    let startCol = -1;
    let endCol = -1;
    for (let c = 0; c < numCols; c++) {
      const dStart = startOfDay(weekDays[c]).getTime();
      const dEnd = endOfDay(weekDays[c]).getTime();
      if (occStartMs <= dEnd && occEndMs >= dStart) {
        if (startCol === -1) startCol = c;
        endCol = c;
      }
    }
    if (startCol === -1 || endCol === -1) continue;

    rawSegments.push({
      segmentKey: `${occ.occurrenceKey}_${weekKeys[startCol]}_${weekKeys[endCol]}`,
      event: occ.event,
      occurrence: occ,
      startCol,
      endCol,
      continuesLeft: startCol === 0 && occStartMs < weekStartMs,
      continuesRight: endCol === numCols - 1 && occEndMs > weekEndMs,
    });
  }

  // Sort: earlier startCol first, longer spans first, all-day first, earlier start time, stable event.id
  rawSegments.sort((a, b) => {
    if (a.startCol !== b.startCol) return a.startCol - b.startCol;
    const spanA = a.endCol - a.startCol;
    const spanB = b.endCol - b.startCol;
    if (spanA !== spanB) return spanB - spanA;
    if (Boolean(a.event.allDay) !== Boolean(b.event.allDay)) {
      return a.event.allDay ? -1 : 1;
    }
    const timeDiff = a.occurrence.start.getTime() - b.occurrence.start.getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.event.id.localeCompare(b.event.id);
  });

  // Greedy first-fit lane packing so overlapping segments stack cleanly
  const laneEndCols: number[] = [];
  const segments: WeekEventSegment[] = rawSegments.map((seg) => {
    let assignedLane = -1;
    for (let l = 0; l < laneEndCols.length; l++) {
      if (laneEndCols[l] < seg.startCol) {
        assignedLane = l;
        break;
      }
    }
    if (assignedLane === -1) {
      assignedLane = laneEndCols.length;
      laneEndCols.push(seg.endCol);
    } else {
      laneEndCols[assignedLane] = seg.endCol;
    }

    for (let c = seg.startCol; c <= seg.endCol; c++) {
      totalByCol[c]++;
      if (assignedLane >= maxVisibleLanes) {
        overflowByCol[c]++;
      }
    }

    return {
      ...seg,
      lane: assignedLane,
    };
  });

  const visibleSegments = segments.filter((seg) => seg.lane < maxVisibleLanes);

  return {
    weekKeys,
    segments,
    visibleSegments,
    overflowByCol,
    totalByCol,
  };
}
