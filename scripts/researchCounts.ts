/**
 * How many people a study had and how many studies a review pooled, read from the abstract without AI
 * (README → Daily research job). Abstracts mix the counts that matter ("Sixteen cohort studies including over 2
 * million participants met inclusion criteria") with search counts ("4,749 studies screened"), subgroup counts
 * ("aspirin (n=4)"), ranges ("sample sizes ranging from 143 to 41,220 participants") and years, so each number is
 * read with the words around it. Checked against every study on the Research page (researchCounts.test.ts).
 */

/** Bump when the reading changes: the Worker re-reads stored studies older than this (worker/mend.ts). */
export const COUNT_VERSION = 2

const PEOPLE =
  /^(participants?|patients?|adults?|subjects?|individuals?|men|women|males?|females?|athletes?|people|persons?|volunteers?|children|adolescents?|youths?|players?|runners?|cyclists?|swimmers?|students?|survivors?|residents?|infants?|neonates?|newborns?|girls?|boys?|mothers?|pregnancies|dyads|respondents?|workers?|employees?|soldiers?|recruits?|veterans?|nurses?|elderly|cases|controls)$/i
/** What a review pools; the first group counts before reports and articles, which can be several per study. */
const STUDY = /^(studies|trials|rcts|cohorts|cohort)$/i
const REPORT = /^(articles|papers|reports|publications)$/i
const STUDY_OR_REPORT = new RegExp(`${STUDY.source}|${REPORT.source}`, 'i')
/** Before a review's "(n = 961)": the people or the studies it counts ("19 RCTs (n = 961)", "16 trial comparisons"). */
const HEAD_OF_N = new RegExp(`${PEOPLE.source}|${STUDY.source}|^(trial|study)$`, 'i')
/** Words that end the look for a noun: a unit means the number was a dose, an age or a time. */
const UNIT =
  /^(years?|y|yrs?|weeks?|wk|months?|days?|hours?|h|minutes?|min|kg|g|mg|µg|μg|mcg|ml|cm|mm|%|times|sessions?|arms?|groups?|sites?|centres?|centers?|countries|hospitals?|databases?|effect|effects|estimates|outcomes|comparisons|items?)$/i
/** Right before a study count, or in the few words after it, these mean it is the search, not what was pooled. */
const SEARCH_BEFORE = /^(screened|screening|retrieved|reviewed|yielded|found|searched|initially)$/i
const SEARCH_AFTER =
  /\b(identified|screened|screening|retrieved|reviewed|assessed for eligibility|full[- ]?texts?|potentially|duplicates?|deduplicated|found|yielded|searched|initially|excluded|removed|records?|citations?|hits)\b/i
/** Next to a head count, these mean people asked or screened, not people studied. */
const NOT_ENROLLED = /^(screened|assessed|approached|invited|contacted|eligible|excluded|responded)$/i
/** A sentence with one of these says what the review ended up with. */
const KEPT =
  /\b(includ\w*|inclusion|met\b|represent\w*|eligib\w*|compris\w*|involv\w*|encompass\w*|pooled|contribut\w*|enroll\w*|enrol\w*|analy[sz]ed|totall?ing|retained|synthesi[sz]ed)/i

const UNITS = 'one two three four five six seven eight nine'.split(' ')
const TEENS = 'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
/** "Twenty-six studies" → "26 studies": abstracts often spell out the count at the start of a sentence. */
export function spelledToDigits(text: string): string {
  return text.replaceAll(
    /\b(?:(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](one|two|three|four|five|six|seven|eight|nine))?|(ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)|(one|two|three|four|five|six|seven|eight|nine))\b/gi,
    (_m, tens?: string, unit?: string, teen?: string, single?: string) => {
      if (teen) return String(10 + TEENS.indexOf(teen.toLowerCase()))
      if (single) return String(1 + UNITS.indexOf(single.toLowerCase()))
      return String(
        20 + 10 * TENS.indexOf((tens ?? '').toLowerCase()) + (unit ? 1 + UNITS.indexOf(unit.toLowerCase()) : 0),
      )
    },
  )
}

/**
 * Text ready to split into words: spelled numbers as digits, "14 554" and "2 million" as one number, "n = 30" as
 * one word, and punctuation apart from the words, so "1,009 participants," still reads as people.
 */
function prepare(text: string, years: boolean): string {
  let t = spelledToDigits(text)
    .replaceAll(/[\u00a0\u2009\u202f]/g, ' ')
    .replaceAll(/(\d+(?:\.\d+)?)\s*(million|thousand|billion)\b/gi, (_m, num: string, scale: string) => {
      const times = scale.toLowerCase() === 'billion' ? 1e9 : scale.toLowerCase() === 'million' ? 1e6 : 1e3
      return String(Math.round(Number(num) * times))
    })
    // "14 554 participants": a space between thousands (only when a group of three digits follows).
    .replaceAll(
      /\b(\d{1,3})((?: \d{3})+)\b(?= [A-Za-z])/g,
      (_m, a: string, rest: string) => a + rest.replaceAll(' ', ''),
    )
    .replaceAll(/\b(\d{1,3}(?:,\d{3})+)\b/g, (m) => m.replaceAll(',', ''))
    .replaceAll(/\b([nNkK])\s*=\s*(\d+)/g, '$1=$2')
  if (years) t = t.replaceAll(/\b(19|20)\d\d\b/g, 'year')
  return t
}

/** Sentences, so that "were included" is read with the number it belongs to. */
const sentences = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z0-9(])|\n+/).filter((s) => s.trim())

const words = (sentence: string) =>
  sentence
    .replaceAll(/[()[\]{};:,]/g, ' $& ')
    .split(/\s+/)
    .filter(Boolean)

const bare = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%]+$/gu, '')

type Found = { value: number; noun: string; at: number; end?: number; sentence: string; index: number }

/** Numbers followed (within four words, no unit between) by a word matching `noun`. */
function numbersBefore(ws: string[], noun: RegExp): { value: number; noun: string; at: number; end: number }[] {
  const out: { value: number; noun: string; at: number; end: number }[] = []
  for (let i = 0; i < ws.length; i++) {
    const m = /^(\d+)$/.exec(ws[i] ?? '')
    if (!m) continue
    const value = Number(m[1])
    if (!Number.isSafeInteger(value) || value <= 0) continue
    for (let j = i + 1; j <= i + 4 && j < ws.length; j++) {
      const raw = ws[j] ?? ''
      const w = bare(raw)
      if (noun.test(w)) {
        out.push({ value, noun: w.toLowerCase(), at: i, end: j })
        break
      }
      // Punctuation, a unit, another number, a dash range ("28-120") or the other kind of count ("six studies
      // involving participants") ends the look.
      if (
        !w ||
        /\d/.test(w) ||
        UNIT.test(w) ||
        /^[-–—/=]/.test(raw) ||
        (noun !== STUDY_OR_REPORT && STUDY_OR_REPORT.test(w))
      )
        break
    }
  }
  return out
}

const near = (ws: string[], from: number, to: number, test: RegExp) =>
  ws.slice(Math.max(0, from), Math.max(0, to)).some((w) => test.test(bare(w)))

/** "ranging from 20 to 78 participants", "between 143 and 41,220": the size of one study, not of all of them. */
const inRange = (ws: string[], at: number) => {
  const before = (ws[at - 1] ?? '').toLowerCase()
  if (before === 'to' || before === '-' || before === '–') return near(ws, at - 6, at, /^(rang\w*|from|sizes?)$/i)
  return before === 'and' && near(ws, at - 6, at, /^(rang\w*|between)$/i)
}

/** Every head count in the text, with where it was found. */
function headCounts(text: string, review: boolean): Found[] {
  const out: Found[] = []
  sentences(prepare(text, false)).forEach((sentence, index) => {
    const ws = words(sentence)
    for (const f of numbersBefore(ws, PEOPLE)) {
      if (inRange(ws, f.at)) continue
      if (near(ws, f.end + 1, f.end + 3, NOT_ENROLLED)) continue
      out.push({ value: f.value, noun: f.noun, at: f.at, sentence, index })
    }
    ws.forEach((w, at) => {
      const m = /^n=(\d+)$/i.exec(bare(w))
      if (!m) return
      const after = bare(ws[at + 1] ?? '')
      // "n = 9 studies", "n = 6/9": a count of studies, or a share of them.
      if (STUDY.test(after) || REPORT.test(after)) return
      // In a review "aspirin (n=4)" counts the studies that tested aspirin. Its head count sits next to people or to
      // the studies themselves: "19 RCTs (n = 961)", "(n = 2067 participants)".
      if (review && !PEOPLE.test(after) && !near(ws, at - 4, at, HEAD_OF_N)) return
      out.push({ value: Number(m[1]), noun: 'n', at, sentence, index })
    })
  })
  return out
}

/**
 * Head count: "n = 120", "120 participants", "1,204 older adults", "over 2 million participants". The largest one
 * found: the total comes before the groups it splits into. In a review, no more people than studies pooled is a
 * misreading (a subgroup or a study count), so there is no head count then.
 */
export function participants(text: string, review = false, studies?: number): number | undefined {
  const values = headCounts(text, review).map((f) => f.value)
  const n = values.length > 0 ? Math.max(...values) : undefined
  if (review && n !== undefined && studies !== undefined && n <= studies) return undefined
  return n
}

/** Every study count in the text, with whether its sentence says it was kept and whether it is a study or report. */
function studyCounts(text: string): (Found & { kept: boolean; people: boolean; study: boolean })[] {
  const out: (Found & { kept: boolean; people: boolean; study: boolean })[] = []
  sentences(prepare(text, true)).forEach((sentence, index) => {
    const ws = words(sentence)
    const kept = KEPT.test(sentence)
    const people = numbersBefore(ws, PEOPLE).length > 0 || /\bn=\d/i.test(sentence)
    const counts = [
      ...numbersBefore(ws, STUDY_OR_REPORT),
      // "n = 9 studies were included".
      ...ws.flatMap((w, at) => {
        const m = /^[nk]=(\d+)$/i.exec(bare(w))
        const noun = bare(ws[at + 1] ?? '')
        return m && STUDY_OR_REPORT.test(noun)
          ? [{ value: Number(m[1]), noun: noun.toLowerCase(), at, end: at + 1 }]
          : []
      }),
    ]
    for (const f of counts) {
      // "identified 4008 records", "977 studies were identified", "52 full-text articles were assessed", but not
      // "28 studies were identified and included".
      const after = ws.slice(f.at + 1, f.end + 4).join(' ')
      const including =
        /^(and|then)? ?included$/i.test(ws.slice(f.end + 3, f.end + 5).join(' ')) || /\bincluded\b/i.test(after)
      if (near(ws, f.at - 1, f.at, SEARCH_BEFORE) || (SEARCH_AFTER.test(after) && !including)) continue
      out.push({ ...f, sentence, index, kept, people, study: STUDY.test(f.noun) })
    }
    // "Of 1018 studies identified, 10 met the eligibility criteria": the noun is left out.
    if (/\b(studies|trials|rcts|articles|reports)\b/i.test(sentence))
      for (const m of sentence.matchAll(
        /(?:^|[,;]\s*|\band\s+)(\d+)\s+(?:were\s+(?:finally\s+|ultimately\s+)?included|met\s+(?:the\s+|all\s+)?(?:inclusion|eligibility)|fulfilled|satisfied)/gi,
      ))
        out.push({
          value: Number(m[1]),
          noun: 'studies',
          at: m.index,
          sentence,
          index,
          kept: true,
          people,
          study: true,
        })
    // "k = 16".
    for (const m of sentence.matchAll(/\bk=(\d+)\b(?! \w)/gi))
      out.push({ value: Number(m[1]), noun: 'k', at: m.index, sentence, index, kept: true, people, study: true })
  })
  return out.filter((f) => f.value > 0)
}

/**
 * Studies pooled, spelled out or in digits: the first count in a sentence that says what was included ("Twenty-five
 * RCTs involving 1464 participants were included; 21 trials enrolled…" is 25), a sentence that also gives the head
 * count first ("we included six new trials… We included 26 trials (involving 186,305 women)" is 26), studies before
 * reports, both kinds when it says "10 RCTs and 19 cohort studies". Counts of the search ("Of 346 studies screened") and years ("searched through June 2026 for
 * interventional studies") are not. With no such sentence, the largest count left.
 */
export function studiesPooled(text: string): number | undefined {
  const all = studyCounts(text)
  const order = (a: Found, b: Found) => a.index - b.index || a.at - b.at
  const kept = all.filter((f) => f.kept).toSorted(order)
  const withPeople = kept.filter((f) => f.people)
  const pick = withPeople.find((f) => f.study) ?? withPeople[0] ?? kept.find((f) => f.study) ?? kept[0]
  // "Ten RCTs and 19 cohort studies involving 33 696 patients": both kinds were pooled.
  const and =
    pick?.end !== undefined &&
    /^and$/i.test(words(pick.sentence)[pick.end + 1] ?? '') &&
    kept.find((f) => f.index === pick.index && f.study && f.at === (pick.end ?? 0) + 2)
  if (pick) return pick.value + (and ? and.value : 0)
  const values = all.map((f) => f.value)
  return values.length > 0 ? Math.max(...values) : undefined
}
