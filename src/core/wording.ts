/** Word lists behind Readability. English only, like the sentence splitter. */

const pairs = (lines: string): [string, string][] =>
  lines
    .trim()
    .split('\n')
    .map((line) => line.split('=').map((side) => side.trim()) as [string, string]);

/** Longer wording and what usually does the same job. Left out: words that can also be a noun or an adjective, such as "a purchase". */
export const SIMPLER = new Map(
  pairs(`
    a large number of = many
    a majority of = most
    a number of = several
    accompany = go with
    accomplish = achieve
    accomplishing = achieving
    additionally = also
    adjacent to = next to
    along the lines of = like
    approximately = about
    as a consequence of = because of
    ascertain = find out
    assist = help
    assisted = helped
    assisting = helping
    assists = helps
    at the present time = now
    at this point in time = now
    attempted to = tried to
    attempting to = trying to
    by means of = by
    cease = stop
    ceased = stopped
    ceases = stops
    commence = start
    commenced = started
    commences = starts
    commencing = starting
    consequently = so
    demonstrate = show
    demonstrated = showed
    demonstrates = shows
    demonstrating = showing
    despite the fact that = although
    due to the fact that = because
    during the course of = during
    elucidate = explain
    elucidates = explains
    endeavored to = tried to
    endeavoured to = tried to
    endeavoring to = trying to
    endeavouring to = trying to
    enumerate = list
    enumerates = lists
    facilitate = help
    facilitated = helped
    facilitates = helps
    facilitating = helping
    for the purpose of = for
    for the reason that = because
    frequently = often
    furthermore = also
    has the ability to = can
    have the ability to = can
    henceforth = from now on
    in addition to = besides
    in close proximity to = near
    in excess of = more than
    in light of the fact that = because
    in order to = to
    in regard to = about
    in regards to = about
    in spite of the fact that = although
    in the event that = if
    in the near future = soon
    in the vicinity of = near
    initially = at first
    is able to = can
    are able to = can
    necessitate = need
    necessitated = needed
    necessitates = needs
    notwithstanding = despite
    numerous = many
    on a regular basis = often
    on the grounds that = because
    owing to the fact that = because
    pertaining to = about
    prior to = before
    purchased = bought
    purchasing = buying
    regarding = about
    remainder = rest
    subsequent to = after
    subsequently = later
    terminate = end
    terminated = ended
    terminates = ends
    terminating = ending
    the majority of = most
    thereafter = then
    until such time as = until
    utilisation of = use of
    utilise = use
    utilised = used
    utilises = uses
    utilising = using
    utilization of = use of
    utilize = use
    utilized = used
    utilizes = uses
    utilizing = using
    was able to = could
    were able to = could
    whereas = while
    with reference to = about
    with regard to = about
    with regards to = about
    with respect to = about
    with the exception of = except for
  `),
);

/** Patterns for words that hedge a claim or puff it up. */
export const QUALIFIERS = [
  'I (?:think|believe|feel|guess|suppose)',
  'we (?:think|believe|feel)',
  'in my (?:humble )?opinion',
  'it seems(?: that)?',
  '(?:seems?|appears?) to',
  // "This kind of house" names a type; "it kind of works" hedges.
  '(?<!\\b(?:a|an|the|this|that|any|what|some|each|every|one|same|which|other|another|new|no) )(?:kind|sort) of',
  'rather(?! than)',
  'more or less',
  'to some extent',
  'a bit',
  'maybe',
  'perhaps',
  'very',
  'quite',
  'somewhat',
  // Not the adjective: "a just society".
  '(?<!\\b(?:a|the|more|most|and) )just',
];

const words = (text: string) => new Set(text.trim().split(/\s+/));

/** End in -ly without being adverbs, or are adverbs no writer would cut. */
export const NOT_ADVERBS = words(`
  ally anomaly apply assembly belly billy bodily bully burly butterfly chilly comely comply costly courtly cowardly cuddly curly daily
  deadly disorderly dragonfly early earthly elderly emily family fatherly folly friendly ghastly ghostly gnarly godly grisly
  heavenly hilly holly homely homily hourly imply italy jelly jolly july kelly kindly leisurely lily likely lively lonely lovely
  manly melancholy molly monopoly monthly motherly multiply nightly oily only orderly polly quarterly rally rely reply sally
  scholarly shapely sickly silly sisterly brotherly slovenly stately steely supply surly tally timely ugly unfriendly unholy
  unlikely unruly weekly wily womanly woolly wooly worldly wrinkly yearly
`);

/** End in -ed after "is" or "was" and describe a state, not something done to the subject. */
export const NOT_PASSIVE = words(`
  advanced ashamed based beloved bored complicated concerned delighted detailed determined embed excited experienced frightened gifted
  hundred indebted indeed interested limited located married naked need organized organised pleased red related retired sacred satisfied
  scared seed skilled sophisticated speed supposed surprised talented tired used varied wicked worried
`);

export const IRREGULAR_PARTICIPLES = words(`
  beaten begun bent bitten blown borne bought bound bred broken brought built burnt cast caught chosen cut dealt done drawn driven dug
  eaten fed felt flown forbidden forgiven forgotten fought found frozen given grown heard held hidden hit hung hurt kept known laid led
  left lent lit lost made meant met mistaken misunderstood outdone overseen overthrown paid proven put read rebuilt rewritten ridden
  said seen sent set sewn shaken shot shown shut sold sought sown spent split spoken spread spun stolen struck stuck sung sunk
  swept sworn taken taught thought thrown told torn undertaken understood withdrawn withheld won worn woven written
`);
