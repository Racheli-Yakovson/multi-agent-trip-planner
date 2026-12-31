function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const payload = JSON.parse(rawBody);

    const transport = parseIfJsonString_(payload.transport, {});
    const days = parseIfJsonString_(payload.days, []);
    const bufferNum = Number(payload.buffer_minutes);
    const bufferMinutes =
      payload.buffer_minutes !== undefined &&
      payload.buffer_minutes !== null &&
      payload.buffer_minutes !== "" &&
      !isNaN(bufferNum)
        ? bufferNum
        : 60;

    const result = runScheduleAndDedupQA_(transport, days, bufferMinutes);

    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    const errorResult = {
      qa_status: "FAIL",
      violations: [
        {
          type: "transport_conflict",
          traveler_id: "system",
          date: "",
          activity_ids: [],
          reason: "Invalid input payload or runtime error: " + err.message
        }
      ],
      revision_notes: "Fix input JSON structure before re-running QA."
    };

    return ContentService
      .createTextOutput(JSON.stringify(errorResult))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function parseIfJsonString_(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch (_) {
      return fallback;
    }
  }
  return value;
}

function parseHHMMToMinutes_(hhmm) {
  if (typeof hhmm !== "string" || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const parts = hhmm.split(":");
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function parseDayKey_(dateStr) {
  return String(dateStr || "").slice(0, 10);
}

function parseIsoToMinutes_(isoStr) {
  if (!isoStr) return null;
  const d = new Date(isoStr);
  const t = d.getTime();
  return isNaN(t) ? null : Math.floor(t / 60000);
}

function runScheduleAndDedupQA_(transport, days, bufferMinutes) {
  const violations = [];
  const seenActivitiesByTraveler = {};
  const slotsByTravelerAndDay = {};

  const outboundArrivalIso = transport && transport.outbound ? transport.outbound.arrival : null;
  const returnDepartureIso = transport && transport.return ? transport.return.departure : null;

  const outboundArrivalDay = outboundArrivalIso ? parseDayKey_(outboundArrivalIso) : null;
  const outboundArrivalMin = outboundArrivalIso ? parseIsoToMinutes_(outboundArrivalIso) : null;

  const returnDepartureDay = returnDepartureIso ? parseDayKey_(returnDepartureIso) : null;
  const returnDepartureMin = returnDepartureIso ? parseIsoToMinutes_(returnDepartureIso) : null;

  const dayList = Array.isArray(days) ? days : [];

  for (let d = 0; d < dayList.length; d++) {
    const day = dayList[d] || {};
    const date = parseDayKey_(day.date);
    const items = Array.isArray(day.items) ? day.items : [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i] || {};
      const activityId = item.activity_id || "";
      const title = item.title || activityId || "unknown";
      const startMin = parseHHMMToMinutes_(item.start_time);
      const endMin = parseHHMMToMinutes_(item.end_time);
      const travelers = Array.isArray(item.traveler_ids) ? item.traveler_ids : [];

      if (startMin === null || endMin === null || endMin <= startMin) {
        violations.push({
          type: "transport_conflict",
          traveler_id: travelers.length ? travelers.join(",") : "all",
          date: date,
          activity_ids: activityId ? [activityId] : [],
          reason: "Invalid time range (" + item.start_time + "-" + item.end_time + ") for " + title + "."
        });
        continue;
      }

      const itemStartIsoMin = date ? parseIsoToMinutes_(date + "T" + item.start_time + ":00") : null;
      const itemEndIsoMin = date ? parseIsoToMinutes_(date + "T" + item.end_time + ":00") : null;

      for (let t = 0; t < travelers.length; t++) {
        const travelerId = travelers[t];

        if (activityId) {
          if (!seenActivitiesByTraveler[travelerId]) {
            seenActivitiesByTraveler[travelerId] = {};
          }
          if (seenActivitiesByTraveler[travelerId][activityId]) {
            violations.push({
              type: "duplicate_activity",
              traveler_id: travelerId,
              date: date,
              activity_ids: [activityId],
              reason: "Activity " + activityId + " (" + title + ") appears more than once for traveler " + travelerId + "."
            });
          } else {
            seenActivitiesByTraveler[travelerId][activityId] = true;
          }
        }

        if (
          outboundArrivalDay === date &&
          outboundArrivalMin !== null &&
          itemStartIsoMin !== null &&
          itemStartIsoMin < outboundArrivalMin + bufferMinutes
        ) {
          violations.push({
            type: "transport_conflict",
            traveler_id: travelerId,
            date: date,
            activity_ids: activityId ? [activityId] : [],
            reason:
              "Activity " + activityId + " starts at " + item.start_time +
              ", less than " + bufferMinutes + "m after outbound arrival (" + outboundArrivalIso + ")."
          });
        }

        if (
          returnDepartureDay === date &&
          returnDepartureMin !== null &&
          itemEndIsoMin !== null &&
          itemEndIsoMin > returnDepartureMin - bufferMinutes
        ) {
          violations.push({
            type: "transport_conflict",
            traveler_id: travelerId,
            date: date,
            activity_ids: activityId ? [activityId] : [],
            reason:
              "Activity " + activityId + " ends at " + item.end_time +
              ", less than " + bufferMinutes + "m before return departure (" + returnDepartureIso + ")."
          });
        }

        const key = date + "__" + travelerId;
        if (!slotsByTravelerAndDay[key]) {
          slotsByTravelerAndDay[key] = [];
        }
        slotsByTravelerAndDay[key].push({
          activity_id: activityId,
          start_time: item.start_time,
          end_time: item.end_time,
          startMin: startMin,
          endMin: endMin
        });
      }
    }
  }

  const keys = Object.keys(slotsByTravelerAndDay);
  for (let k = 0; k < keys.length; k++) {
    const key = keys[k];
    const parts = key.split("__");
    const date = parts[0];
    const travelerId = parts[1];
    const slots = slotsByTravelerAndDay[key].slice().sort(function (a, b) {
      return a.startMin - b.startMin;
    });

    for (let i = 1; i < slots.length; i++) {
      const prev = slots[i - 1];
      const curr = slots[i];
      if (curr.startMin < prev.endMin) {
        const ids = [];
        if (prev.activity_id) ids.push(prev.activity_id);
        if (curr.activity_id) ids.push(curr.activity_id);

        violations.push({
          type: "time_overlap",
          traveler_id: travelerId,
          date: date,
          activity_ids: ids,
          reason:
            prev.activity_id + " (" + prev.start_time + "-" + prev.end_time + ") overlaps with " +
            curr.activity_id + " (" + curr.start_time + "-" + curr.end_time + ")."
        });
      }
    }
  }

  const qaStatus = violations.length === 0 ? "PASS" : "FAIL";
  const revisionNotes =
    qaStatus === "PASS"
      ? ""
      : violations
          .map(function (v) {
            return "[" + v.type + "] " + v.date + " (" + v.traveler_id + "): " + v.reason;
          })
          .join(" | ");

  return {
    qa_status: qaStatus,
    violations: violations,
    revision_notes: revisionNotes
  };
}