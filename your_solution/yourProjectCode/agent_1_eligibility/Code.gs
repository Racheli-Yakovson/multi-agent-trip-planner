function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const body = JSON.parse(raw);

    let scenario = typeof body.scenario === "string"
      ? JSON.parse(body.scenario)
      : (body.scenario || {});

    if (scenario && typeof scenario.run_id === "string" && scenario.run_id.trim().startsWith("{")) {
      try {
        const inner = JSON.parse(scenario.run_id);
        scenario = Object.assign({}, inner, scenario, { run_id: inner.run_id || scenario.run_id });
      } catch (_) {}
    }

    const rules = typeof body.rules === "string"
      ? JSON.parse(body.rules)
      : (body.rules || {});

    const result = evaluateEligibility(scenario, rules);

    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({
        eligible_destinations: [],
        blocked_destinations: [],
        traveler_restrictions: [],
        notes: ["Error in eligibility engine: " + err.message]
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function evaluateEligibility(scenario, rules) {
  const destinations = Array.isArray(scenario.destinations_allowed) && scenario.destinations_allowed.length > 0
    ? scenario.destinations_allowed
    : (scenario.destination ? [scenario.destination] : []);

  const travelers = Array.isArray(scenario.travelers) ? scenario.travelers : [];
  const destRules = rules.destination_rules || {};
  const dietarySupport = rules.dietary_support || {};
  const passportDays = Number(rules.require_passport_valid_after_return_days || 0);
  const abroadOnly = Boolean(
    rules.abroad_only !== undefined ? rules.abroad_only : scenario.abroad_only
  );

  const rawReturnDate =
    scenario.return_date ||
    (scenario.trip && (scenario.trip.end_date || scenario.trip.return_date)) ||
    null;

  const returnDate = rawReturnDate ? new Date(String(rawReturnDate).slice(0, 10) + "T00:00:00Z") : null;
  const minPassportDate = returnDate && !Number.isNaN(returnDate.getTime())
    ? new Date(returnDate.getTime() + passportDays * 86400000)
    : null;

  const eligible_destinations = [];
  const blockedMap = new Map();
  const traveler_restrictions = [];
  const notes = [];

  const addBlocked = (dest, reason) => {
    if (!blockedMap.has(dest)) blockedMap.set(dest, new Set());
    blockedMap.get(dest).add(reason);
  };

  const getTravelerId = (t) => t.traveler_id || t.id || t.name || "unknown";
  const getPassportExpiry = (t) => t.passport_expiry || t.passport_expires || "";

  const failedPassportTravelers = travelers.filter(t => {
    if (!minPassportDate) return false;
    const expRaw = getPassportExpiry(t);
    if (!expRaw) return true;
    const exp = new Date(String(expRaw).slice(0, 10) + "T00:00:00Z");
    return Number.isNaN(exp.getTime()) || exp < minPassportDate;
  });

  if (failedPassportTravelers.length > 0 && minPassportDate) {
    notes.push(
      "Passport validity check failed for: " +
      failedPassportTravelers.map(t => getTravelerId(t)).join(", ") +
      " (required >= " + minPassportDate.toISOString().slice(0, 10) + ")."
    );
  }

  for (const dest of destinations) {
    const dRule = destRules[dest] || {};
    const requiresPassport = Boolean(dRule.requires_passport);
    const maxStairsSupported =
      dRule.max_stairs_supported === undefined || dRule.max_stairs_supported === null
        ? null
        : Number(dRule.max_stairs_supported);

    let destBlocked = false;

    if (abroadOnly && requiresPassport === false) {
      destBlocked = true;
      addBlocked(dest, "Blocked because abroad_only is true.");
    }

    for (const t of travelers) {
      const travelerId = getTravelerId(t);
      const passportExpiry = getPassportExpiry(t);
      const reasons = [];
      let status = "ok";

      if (requiresPassport) {
        const isFailed = failedPassportTravelers.some(ft => getTravelerId(ft) === travelerId);
        if (isFailed) {
          status = "blocked";
          destBlocked = true;
          reasons.push(
            "Passport expiry (" + (passportExpiry || "missing") +
            ") does not meet required date >= " +
            (minPassportDate ? minPassportDate.toISOString().slice(0, 10) : "N/A") + "."
          );
          addBlocked(dest, "Traveler " + travelerId + " fails passport validity for " + dest + ".");
        }
      }

      const travelerMaxStairs =
        t.max_stairs === undefined || t.max_stairs === null || t.max_stairs === ""
          ? null
          : Number(t.max_stairs);

      if (
        maxStairsSupported !== null &&
        !Number.isNaN(maxStairsSupported) &&
        travelerMaxStairs !== null &&
        !Number.isNaN(travelerMaxStairs) &&
        travelerMaxStairs < maxStairsSupported
      ) {
        if (status !== "blocked") status = "restricted";
        reasons.push(
          "Traveler max_stairs (" + travelerMaxStairs + ") is lower than destination max_stairs_supported (" + maxStairsSupported + ")."
        );
      }

      const diets = Array.isArray(t.dietary)
        ? t.dietary
        : (typeof t.dietary === "string" && t.dietary.trim() ? [t.dietary.trim()] : []);

      for (const diet of diets) {
        const supported = dietarySupport[diet];
        if (Array.isArray(supported) && !supported.includes(dest)) {
          if (status === "ok") status = "restricted";
          reasons.push('Dietary "' + diet + '" is not supported in ' + dest + ".");
        }
      }

      traveler_restrictions.push({
        traveler_id: travelerId,
        destination: dest,
        status,
        reasons
      });
    }

    if (!destBlocked) {
      eligible_destinations.push(dest);
    }
  }

  const blocked_destinations = Array.from(blockedMap.entries()).map(([destination, set]) => ({
    destination,
    reasons: Array.from(set)
  }));

  return {
    eligible_destinations,
    blocked_destinations,
    traveler_restrictions,
    notes
  };
}
