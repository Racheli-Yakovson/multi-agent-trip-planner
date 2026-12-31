function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const payload = JSON.parse(rawBody);

    const itinerary = parseIfJsonString_(payload.itinerary, {});
    const catalog = parseIfJsonString_(payload.catalog, {});
    const budgetCaps = parseIfJsonString_(payload.budget_caps, {});
    const travelerIds = parseIfJsonString_(payload.traveler_ids, []);

    const result = runBudgetAndSchemaAudit_(itinerary, catalog, budgetCaps, travelerIds);

    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({
        budget_ok: false,
        schema_ok: false,
        budget: { transport: 0, lodging: 0, activities: 0, total: 0, per_traveler: {} },
        violations: [
          {
            type: "schema_error",
            field: "payload",
            traveler_id: "system",
            expected: "valid JSON",
            actual: "parse_error",
            reason: "Invalid input JSON: " + err.message
          }
        ],
        revision_notes: "[schema_error] Fix input JSON structure before re-running budget audit."
      }))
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

function toNum_(v) {
  const n = Number(v);
  return isFinite(n) ? n : 0;
}

function round2_(v) {
  return Math.round(toNum_(v) * 100) / 100;
}

function normalizeById_(section) {
  const map = {};
  if (Array.isArray(section)) {
    for (let i = 0; i < section.length; i++) {
      const item = section[i];
      if (item && item.id) {
        map[String(item.id)] = item;
      }
    }
    return map;
  }
  if (section && typeof section === "object") {
    return section;
  }
  return map;
}

function calcNights_(checkIn, checkOut, fallbackDaysCount) {
  if (checkIn && checkOut) {
    const d1 = new Date(String(checkIn).slice(0, 10) + "T00:00:00Z");
    const d2 = new Date(String(checkOut).slice(0, 10) + "T00:00:00Z");
    const diff = Math.round((d2.getTime() - d1.getTime()) / 86400000);
    if (!isNaN(diff) && diff > 0) return diff;
  }
  return fallbackDaysCount > 1 ? fallbackDaysCount - 1 : fallbackDaysCount;
}

function runBudgetAndSchemaAudit_(itinerary, catalog, budgetCaps, travelerIds) {
  const violations = [];
  let schemaOk = true;

  if (!itinerary || typeof itinerary !== "object") {
    schemaOk = false;
    violations.push({
      type: "schema_error",
      field: "itinerary",
      traveler_id: "all",
      expected: "object",
      actual: typeof itinerary,
      reason: "Missing or invalid itinerary object."
    });
  }

  const days = Array.isArray(itinerary.days) ? itinerary.days : null;
  if (!days) {
    schemaOk = false;
    violations.push({
      type: "schema_error",
      field: "itinerary.days",
      traveler_id: "all",
      expected: "array",
      actual: typeof itinerary.days,
      reason: "Missing days array in itinerary."
    });
  }

  // Normalize catalog arrays -> ID maps
  const transportCatalog = normalizeById_(catalog && catalog.transport);
  const hotelsCatalog = normalizeById_(catalog && catalog.hotels);
  const activitiesCatalog = normalizeById_(catalog && catalog.activities);

  const travelersList = Array.isArray(travelerIds)
    ? travelerIds
    : (typeof travelerIds === "string" && travelerIds.trim() ? travelerIds.split(",").map(s => s.trim()) : []);

  // 2. Transport cost recalculation (supports price_pp or price)
  let transportCost = 0;
  const transportObj = itinerary.transport || {};
  const legs = ["outbound", "return"];
  for (let i = 0; i < legs.length; i++) {
    const leg = transportObj[legs[i]];
    if (leg && leg.id) {
      const item = transportCatalog[leg.id];
      const legTravelers = Array.isArray(leg.traveler_ids) && leg.traveler_ids.length
        ? leg.traveler_ids
        : travelersList;

      if (!item) {
        schemaOk = false;
        violations.push({
          type: "unverified_zero_or_missing_price",
          field: "transport." + legs[i] + ".id",
          traveler_id: "all",
          expected: "catalog price for " + leg.id,
          actual: "missing",
          reason: "Transport ID " + leg.id + " not found in catalog."
        });
      } else if (typeof item.price_pp === "number") {
        const count = legTravelers.length || 1;
        transportCost += toNum_(item.price_pp) * count;
      } else if (typeof item.price === "number") {
        transportCost += toNum_(item.price);
      } else {
        schemaOk = false;
        violations.push({
          type: "unverified_zero_or_missing_price",
          field: "transport." + legs[i] + ".id",
          traveler_id: "all",
          expected: "catalog price for " + leg.id,
          actual: "missing",
          reason: "Transport ID " + leg.id + " has no price/price_pp in catalog."
        });
      }
    }
  }

  // 3. Lodging cost recalculation (supports room_price_per_night or price_per_night)
  let lodgingCost = 0;
  const lodgingList = Array.isArray(itinerary.lodging)
    ? itinerary.lodging
    : (itinerary.lodging && typeof itinerary.lodging === "object" ? [itinerary.lodging] : []);

  for (let l = 0; l < lodgingList.length; l++) {
    const lod = lodgingList[l] || {};
    if (!lod.hotel_id) continue;
    const hotel = hotelsCatalog[lod.hotel_id];
    const nights = toNum_(lod.nights || calcNights_(lod.check_in, lod.check_out, days ? days.length : 0));
    const lodTravelers = Array.isArray(lod.traveler_ids) && lod.traveler_ids.length
      ? lod.traveler_ids
      : travelersList;

    if (!hotel || nights <= 0) {
      schemaOk = false;
      violations.push({
        type: "unverified_zero_or_missing_price",
        field: "lodging[" + l + "].hotel_id",
        traveler_id: "all",
        expected: "valid hotel price & nights",
        actual: "missing_or_zero",
        reason: "Lodging cost could not be verified from catalog for " + lod.hotel_id + "."
      });
      continue;
    }

    let pricePerNight = null;
    if (typeof hotel.price_per_night === "number") {
      pricePerNight = hotel.price_per_night;
    } else if (hotel.room_price_per_night && typeof hotel.room_price_per_night === "object") {
      const roomKey = lod.room_id && hotel.room_price_per_night[lod.room_id] !== undefined
        ? lod.room_id
        : (hotel.room_price_per_night.double !== undefined ? "double" : "single");
      if (typeof hotel.room_price_per_night[roomKey] === "number") {
        pricePerNight = hotel.room_price_per_night[roomKey];
      }
    }

    if (pricePerNight === null) {
      schemaOk = false;
      violations.push({
        type: "unverified_zero_or_missing_price",
        field: "lodging[" + l + "].hotel_id",
        traveler_id: "all",
        expected: "valid hotel room price",
        actual: "missing",
        reason: "Hotel " + lod.hotel_id + " missing room price in catalog."
      });
      continue;
    }

    const defaultRooms = lod.room_id === "single"
      ? (lodTravelers.length || 1)
      : Math.ceil((lodTravelers.length || 1) / 2);
    const rooms = toNum_(lod.rooms || defaultRooms);
    lodgingCost += pricePerNight * nights * rooms;
  }

  // 4. Activities & per-traveler recalculation (supports price_pp or price)
  let activitiesCost = 0;
  const perTraveler = {};
  for (let t = 0; t < travelersList.length; t++) {
    perTraveler[travelersList[t]] = 0;
  }

  const sharedPerTraveler = travelersList.length > 0 ? (transportCost + lodgingCost) / travelersList.length : 0;
  for (const tid in perTraveler) {
    perTraveler[tid] += sharedPerTraveler;
  }

  if (days) {
    for (let d = 0; d < days.length; d++) {
      const items = Array.isArray(days[d].items) ? days[d].items : [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i] || {};
        const actId = item.activity_id;
        const actCatalog = actId ? activitiesCatalog[actId] : null;
        const actTravelers = Array.isArray(item.traveler_ids) && item.traveler_ids.length
          ? item.traveler_ids
          : travelersList;

        const hasValidPrice = actCatalog && (typeof actCatalog.price_pp === "number" || typeof actCatalog.price === "number");
        if (!actId || !hasValidPrice) {
          schemaOk = false;
          violations.push({
            type: "unverified_zero_or_missing_price",
            field: "days[" + d + "].items[" + i + "].activity_id",
            traveler_id: actTravelers.join(",") || "all",
            expected: "catalog price for " + actId,
            actual: "missing_or_zero",
            reason: "Activity " + actId + " missing verified price in catalog."
          });
          continue;
        }

        const price = typeof actCatalog.price_pp === "number" ? toNum_(actCatalog.price_pp) : toNum_(actCatalog.price);
        const pricingMode = actCatalog.pricing_mode || "per_person";
        if (pricingMode === "flat") {
          activitiesCost += price;
          const share = actTravelers.length ? price / actTravelers.length : 0;
          for (let t = 0; t < actTravelers.length; t++) {
            const tid = actTravelers[t];
            perTraveler[tid] = toNum_(perTraveler[tid]) + share;
          }
        } else {
          activitiesCost += price * actTravelers.length;
          for (let t = 0; t < actTravelers.length; t++) {
            const tid = actTravelers[t];
            perTraveler[tid] = toNum_(perTraveler[tid]) + price;
          }
        }
      }
    }
  }

  const roundedPerTraveler = {};
  for (const tid in perTraveler) {
    roundedPerTraveler[tid] = round2_(perTraveler[tid]);
  }

  const total = round2_(transportCost + lodgingCost + activitiesCost);
  const computedBudget = {
    transport: round2_(transportCost),
    lodging: round2_(lodgingCost),
    activities: round2_(activitiesCost),
    total: total,
    per_traveler: roundedPerTraveler
  };

  // 5. Compare against reported budget if present
  if (itinerary.budget && typeof itinerary.budget.total === "number") {
    if (Math.abs(toNum_(itinerary.budget.total) - total) > 0.01) {
      violations.push({
        type: "budget_mismatch",
        field: "budget.total",
        traveler_id: "all",
        expected: total,
        actual: itinerary.budget.total,
        reason: "Reported budget.total (" + itinerary.budget.total + ") does not match recalculated total (" + total + ")."
      });
    }
  }

  // 6. Check group & per-traveler caps
  let groupShortfall = 0;
  const groupMax = budgetCaps && budgetCaps.group_max !== undefined && budgetCaps.group_max !== null
    ? Number(budgetCaps.group_max)
    : null;
  if (groupMax !== null && !isNaN(groupMax) && total > groupMax) {
    groupShortfall = round2_(total - groupMax);
    violations.push({
      type: "group_budget_exceeded",
      field: "budget.total",
      traveler_id: "all",
      expected: groupMax,
      actual: total,
      reason: "Total cost (" + total + ") exceeds group cap (" + groupMax + ") by " + groupShortfall + "."
    });
  }

  const perTravelerCaps = Object.assign({}, (budgetCaps && budgetCaps.per_traveler) || {});
  if (Array.isArray(budgetCaps && budgetCaps.travelers)) {
    for (let i = 0; i < budgetCaps.travelers.length; i++) {
      const tr = budgetCaps.travelers[i];
      if (!tr || typeof tr !== "object") continue;
      const tid = tr.traveler_id || tr.id;
      const capVal = tr.personal_budget_ils != null ? tr.personal_budget_ils : tr.budget_cap;
      if (tid && capVal !== undefined && capVal !== null && capVal !== "" && !isNaN(Number(capVal))) {
        perTravelerCaps[String(tid)] = Number(capVal);
      }
    }
  }

  for (const tid in perTravelerCaps) {
    const cap = toNum_(perTravelerCaps[tid]);
    const actual = toNum_(perTraveler[tid]);
    if (actual > cap) {
      const diff = round2_(actual - cap);
      violations.push({
        type: "traveler_budget_exceeded",
        field: "budget.per_traveler." + tid,
        traveler_id: tid,
        expected: cap,
        actual: actual,
        reason: "Traveler " + tid + " cost (" + actual + ") exceeds cap (" + cap + ") by " + diff + "."
      });
    }
  }

  const budgetOk = schemaOk && violations.length === 0;

  const hasBudgetExceeded = violations.some(function (v) {
    return v.type === "group_budget_exceeded" || v.type === "traveler_budget_exceeded";
  });

  let revisionNotes = budgetOk
    ? ""
    : violations.map(function (v) {
        return "[" + v.type + "] " + v.field + " (" + v.traveler_id + "): " + v.reason;
      }).join(" | ");

  if (!budgetOk && hasBudgetExceeded) {
    revisionNotes += " | ACTION REQUIRED: Reduce total cost by at least " +
      groupShortfall +
      " by replacing expensive flights/hotels/activities with cheaper alternatives from catalog_json, or removing optional paid activities (keep 1-2 key activities per day max) while keeping start_date and end_date unchanged.";
  }

  return {
    budget_ok: budgetOk,
    schema_ok: schemaOk,
    budget: computedBudget,
    violations: violations,
    revision_notes: revisionNotes
  };
}