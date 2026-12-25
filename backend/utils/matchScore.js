/**
 * Intelligent, Transparent Recommendation Scorer for CampusHub.
 * Matches student interests & skills (predefined + custom) against:
 *  - Committee tags
 *  - Committee name
 *  - Committee category
 *  - Committee description
 * 
 * Uses normalized, whole-word and phrase matching to eliminate false positives
 * (e.g. interest 'ai' will NOT falsely match 'chairperson' or 'email').
 */

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "of", "in", "for", "with", "to", "at", "by", "from",
  "club", "society", "committee", "team", "student", "campus", "hub", "chapter", "group"
]);

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeTerm(term) {
  return (term || "").toString().toLowerCase().trim();
}

// Category synonyms mapping to connect related interests to committee categories
const CATEGORY_MAP = {
  technical: new Set(["technical", "tech", "coding", "programming", "software", "ai", "ml", "robotics", "hackathon", "web development", "cybersecurity", "data", "cloud", "iot", "machine learning"]),
  cultural: new Set(["cultural", "dance", "music", "drama", "theatre", "theatrical", "singing", "fest", "arts", "instrumental", "acting"]),
  sports: new Set(["sports", "athletics", "fitness", "cricket", "football", "basketball", "volleyball", "badminton", "chess", "gym", "esports"]),
  literary: new Set(["literary", "debate", "debating", "quiz", "quizzing", "writing", "content writing", "poetry", "public speaking", "journalism", "elocution"]),
  social: new Set(["social", "social work", "ngo", "community", "volunteering", "welfare", "environment", "nature", "blood donation"]),
  research: new Set(["research", "innovation", "science", "astronomy", "physics", "experiments", "paper"]),
  placement: new Set(["placement", "career", "interview", "aptitude", "internship", "corporate", "resume"]),
};

function termMatchesCategory(term, category) {
  const normTerm = normalizeTerm(term);
  const normCat = normalizeTerm(category);
  if (!normCat) return false;
  if (normTerm === normCat) return true;
  if (CATEGORY_MAP[normCat] && CATEGORY_MAP[normCat].has(normTerm)) return true;
  return false;
}

function wordMatchesText(term, text) {
  if (!term || !text) return false;
  const normTerm = normalizeTerm(term);
  const normText = normalizeTerm(text);
  if (normTerm.length < 2) return false;

  // Exact phrase match with word boundaries
  if (normText.includes(normTerm)) {
    const regex = new RegExp(`(^|[^a-z0-9])${escapeRegex(normTerm)}([^a-z0-9]|$)`, "i");
    return regex.test(normText);
  }
  return false;
}

function computeMatchScore(user, committee) {
  if (!user || !committee) return 0;

  const rawInterests = (user.interests || []).map(normalizeTerm).filter(Boolean);
  const rawSkills = (user.skills || []).map(normalizeTerm).filter(Boolean);

  if (rawInterests.length === 0 && rawSkills.length === 0) return 0;

  const interests = [...new Set(rawInterests)];
  const skills = [...new Set(rawSkills)];

  const tags = (committee.tags || []).map(normalizeTerm).filter(Boolean);
  const commName = normalizeTerm(committee.name);
  const commDesc = normalizeTerm(committee.description);
  const commCat = normalizeTerm(committee.category);

  let score = 0;

  // 1. Evaluate Interests
  for (const interest of interests) {
    if (STOPWORDS.has(interest)) continue;

    // A. Tag match: +3 points
    if (tags.some((t) => t === interest || wordMatchesText(interest, t))) {
      score += 3;
      continue;
    }

    // B. Committee Name match: +3 points
    if (wordMatchesText(interest, commName)) {
      score += 3;
      continue;
    }

    // C. Category match: +2 points
    if (termMatchesCategory(interest, commCat)) {
      score += 2;
      continue;
    }

    // D. Description match: +1 point (only whole-word / phrase)
    if (wordMatchesText(interest, commDesc)) {
      score += 1;
      continue;
    }
  }

  // 2. Evaluate Skills
  for (const skill of skills) {
    if (STOPWORDS.has(skill)) continue;

    // A. Tag match: +2 points
    if (tags.some((t) => t === skill || wordMatchesText(skill, t))) {
      score += 2;
      continue;
    }

    // B. Committee Name match: +2 points
    if (wordMatchesText(skill, commName)) {
      score += 2;
      continue;
    }

    // C. Category match: +1 point
    if (termMatchesCategory(skill, commCat)) {
      score += 1;
      continue;
    }

    // D. Description match: +1 point
    if (wordMatchesText(skill, commDesc)) {
      score += 1;
      continue;
    }
  }

  return score;
}

function rankCommitteesForUser(user, committees) {
  if (!Array.isArray(committees)) return [];

  // Deduplicate committees by ID
  const seenIds = new Set();
  const uniqueCommittees = [];
  for (const c of committees) {
    const id = String(c._id || c.id || "");
    if (id && !seenIds.has(id)) {
      seenIds.add(id);
      uniqueCommittees.push(c);
    }
  }

  return uniqueCommittees
    .map((c) => ({
      committee: c,
      score: computeMatchScore(user, c),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.committee.name || "").localeCompare(b.committee.name || "");
    });
}

module.exports = { computeMatchScore, rankCommitteesForUser, termMatchesCategory, wordMatchesText };
