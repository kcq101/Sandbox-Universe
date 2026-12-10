// Conversations: short back-and-forth exchanges built only from what the two speakers know,
// feel and can see. The simulation decides what happens (who passes on which news, whether it
// turns sour); this file only words it. Lines are chosen with hashes, never the simulation's
// dice, so changing the dialogue can never change the world.
import type { Agent, SimEvent } from './types';
import type { Sim } from './sim';
import { hash01 } from './rng';
import { ageOf, BASE_PRICE, seasonOf } from './constants';

export interface Line { by: number; text: string }

export interface TalkInfo {
  teller: Agent;
  listener: Agent;
  mood: 'good' | 'bad';
  /** news the simulation just passed from teller to listener */
  news?: { eventId: number; claim: string };
  /** the simulation recorded a quarrel */
  argued: boolean;
}

/** Game minutes between lines of a conversation. */
export const LINE_MINUTES = 6;

const NEG = new Set(['argument', 'brawl', 'feud', 'embezzlement', 'business_closed', 'shortchanged', 'laid_off', 'wage_cut', 'fire', 'destroyed', 'storm', 'flood', 'food_shortage', 'blight', 'price_spike', 'departure', 'treasury_lost', 'breakup', 'drought', 'harsh_winter', 'rats']);
const POS = new Set(['rescue', 'discovery', 'elected', 'festival', 'business_opened', 'wedding', 'birth', 'built', 'bumper_harvest', 'tech', 'ore_seam', 'fish_bloom', 'windfall', 'windfall_person', 'arrival', 'coming_of_age', 'drought_end', 'shortage_over', 'wage_raise', 'hired']);
const LOVE = new Set(['romance', 'wedding']);
const FIGHT = new Set(['argument', 'brawl', 'feud']);
const ARTICLES = /^(A|An|The|Apparently|Word|Builders|Villagers|Some|Someone)\b/;

/** Lower-case the first word of a claim for mid-sentence use, but never a name. */
const lc = (t: string) => (ARTICLES.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const stop = (t: string) => t.replace(/[.!?…]+$/, '');
/** compare lines ignoring numbers, so "5.2 coins" and "5.3 coins" count as the same remark */
const gist = (t: string) => t.replace(/[\d.]+/g, '#');

type Topic = { kind: string; text: string; personal?: boolean; about?: number };

export function writeConversation(sim: Sim, info: TalkInfo, seed: number): Line[] {
  // two lines in a row from the same person become one ("You said it. See you at supper.")
  const out: Line[] = [];
  for (const l of compose(sim, info, seed)) {
    const last = out[out.length - 1];
    if (last && last.by === l.by && l.text !== '❤' && last.text !== '❤') last.text += ' ' + l.text;
    else out.push({ ...l });
  }
  return out;
}

function compose(sim: Sim, info: TalkInfo, seed: number): Line[] {
  const s = sim.s;
  const { teller: T, listener: L } = info;
  let k = 0;
  const R = () => hash01(seed, ++k);
  const pick = <X,>(arr: X[]): X => arr[Math.floor(R() * arr.length) % arr.length];
  const day = sim.day;
  const age = (a: Agent) => ageOf(a.birthDay, day);
  const kid = (a: Agent) => age(a) < 13;
  const rel = (a: Agent, b: Agent) => a.rel[b.id];
  const tag = (a: Agent, b: Agent) => rel(a, b)?.tag ?? '';
  const warm = (a: Agent) => a.traits.agreeableness > 0.62;
  const curt = (a: Agent) => a.traits.agreeableness < 0.35;
  const chatty = (a: Agent) => a.traits.extraversion > 0.66;
  const worrier = (a: Agent) => a.traits.neuroticism > 0.66;
  const he = (a: Agent) => (a.sex === 'f' ? 'she' : 'he');
  const him = (a: Agent) => (a.sex === 'f' ? 'her' : 'him');
  const alive = (id: number) => { const x = id >= 0 ? sim.agent(id) : undefined; return x && x.alive ? x : undefined; };
  const couple = (a: Agent, b: Agent) => a.spouseId === b.id || a.partnerId === b.id;
  const parentOf = (p: Agent, c: Agent) => c.parents.includes(p.id);
  const call = (a: Agent, b: Agent) => {
    if (a.spouseId === b.id) return pick(['love', 'dear', 'my heart']);
    if (parentOf(b, a)) return b.sex === 'f' ? 'Mum' : 'Pa';
    return b.first;
  };
  /** how a feels about c: >0 fond, <0 dislikes */
  const regard = (a: Agent, c: Agent | undefined) => {
    if (!c) return 0;
    if (c.id === a.id) return 100;
    if (couple(a, c) || parentOf(a, c) || parentOf(c, a)) return 80;
    const r = a.rel[c.id];
    return r ? r.affection + r.trust * 0.4 - r.rivalry : 0;
  };
  /** what a has said in the last day, so nobody repeats themselves */
  const recent = (a: Agent) => new Set(a.talk.filter((t) => s.minute - t.minute < 1440).flatMap((t) => (t.lines ?? []).filter((l) => l.by === a.id).flatMap((l) => l.text.split(/(?<=[.!?]) /)).map(gist)));
  /** pick something this person hasn't said today, if there is anything */
  const fresh = (a: Agent, options: string[]) => { const r = recent(a); const f = options.filter((o) => !r.has(gist(o))); return pick(f.length ? f : options); };
  const hour = Math.floor((s.minute % 1440) / 60);
  const lines: Line[] = [];
  const say = (a: Agent, text: string) => { if (text) lines.push({ by: a.id, text }); };

  // ---- grounded things a villager can bring up about their own life ----
  const topics = (a: Agent, other: Agent): Topic[] => {
    const out: Topic[] = [];
    const w = s.world.weather, season = seasonOf(day);
    if (w === 'rain') out.push({ kind: 'weather', text: pick(['This rain won\'t quit.', 'Wet enough for you?', 'Good for the fields, at least.']) });
    if (w === 'storm') out.push({ kind: 'weather', text: pick(['Batten everything down tonight.', 'Did you hear that thunder?']) });
    if (w === 'snow') out.push({ kind: 'weather', text: pick(['Cold as a smith\'s anvil out here.', 'Snow\'s settling in.']) });
    if (w === 'fog') out.push({ kind: 'weather', text: 'Can\'t see the lake for the fog.' });
    if (w === 'clear') out.push({ kind: 'weather', text: season === 1 ? 'Hot one today.' : season === 3 ? 'Clear, but bitter cold.' : 'Fine day, isn\'t it?' });
    if (kid(a) || kid(other)) return out;
    if (a.needs.hunger < 30) out.push({ kind: 'worry', personal: true, text: pick(['I\'ve hardly eaten today.', 'My stomach\'s been growling all morning.']) });
    if (a.needs.energy < 25) out.push({ kind: 'tired', text: 'I\'m dead on my feet.' });
    const bread = s.market.price.bread ?? BASE_PRICE.bread;
    if (bread > BASE_PRICE.bread * 1.4) out.push({ kind: 'prices', text: `Have you seen the price of bread? ${bread.toFixed(1)} coins a loaf!` });
    else if (bread < BASE_PRICE.bread * 0.85) out.push({ kind: 'prices', text: 'Bread\'s cheap this week, at least.' });
    const biz = a.businessId >= 0 ? sim.business(a.businessId) : undefined;
    if (biz && biz.open) {
      const owner = biz.ownerId === a.id;
      if (biz.daysLosing >= 3) out.push({ kind: 'worry', personal: true, text: owner ? `${biz.name} is losing money. I don't know how long I can keep it open.` : `Things are slow at ${biz.name}. I'm worried for my job.` });
      else if (owner) out.push({ kind: 'goodwork', text: `${biz.name} is doing all right, touch wood.` });
    }
    switch (a.occupation) {
      case 'farmer': out.push(season === 3 ? { kind: 'worry', text: 'Nothing grows in this cold.' } : { kind: 'goodwork', text: ['Planting\'s nearly done.', 'The crops love this heat.', 'Harvest\'s coming in.'][season] }); break;
      case 'fisher': out.push(s.world.fishStock < 400 ? { kind: 'worry', text: 'The fish aren\'t biting like they used to.' } : { kind: 'goodwork', text: 'Good catch this morning.' }); break;
      case 'woodcutter': out.push({ kind: 'tired', text: 'Felled three trees before noon.' }); break;
      case 'quarrier': case 'miner': out.push({ kind: 'tired', text: 'My back\'s done in from the quarry.' }); break;
      case 'baker': out.push({ kind: 'tired', text: 'Ovens were lit before dawn.' }); break;
      case 'smith': out.push({ kind: 'tired', text: 'The forge has been roaring all day.' }); break;
      case 'innkeeper': out.push({ kind: 'goodwork', text: 'Busy night at the inn ahead.' }); break;
      case 'unemployed': out.push({ kind: 'worry', personal: true, text: 'Still looking for work, if you hear of anything.' }); break;
      case 'retired': out.push({ kind: 'idle', text: 'Nothing to do but watch the river these days.' }); break;
    }
    const single = a.spouseId < 0 && a.partnerId < 0;
    const amb: Record<string, Topic | null> = {
      own_business: { kind: 'dream', personal: true, text: `One day I'll have a ${(a.ambitionDetail || 'business').replace(/_/g, ' ')} of my own.` },
      wealth: { kind: 'wish', text: 'I\'m putting aside every coin I can.' },
      family: single ? { kind: 'dream', personal: true, text: 'I\'d like a family of my own someday.' } : { kind: 'wish', text: 'Family\'s what matters, in the end.' },
      leadership: { kind: 'opinion', text: 'This village needs a firmer hand, if you ask me.' },
      mastery: { kind: 'dream', text: 'I\'m getting better at my trade every week.' },
      romance: single ? { kind: 'dream', personal: true, text: 'Do you think anyone\'s looking for a sweetheart?' } : null,
      wanderlust: { kind: 'dream', personal: true, text: 'Sometimes I wonder what\'s past the hills.' },
      community: { kind: 'opinion', text: 'We ought to do more for the families who are struggling.' },
      comfort: { kind: 'wish', text: 'All I want is a quiet evening by the fire.' },
    };
    if (amb[a.ambition]) out.push(amb[a.ambition]!);
    const kids = a.children.map(alive).filter((c): c is Agent => !!c && age(c) < 13);
    if (kids.length) { const c = pick(kids); out.push({ kind: 'family', personal: true, about: c.id, text: age(c) < 1 ? `${c.first} kept us up half the night.` : pick([`${c.first} is growing like a weed.`, `${c.first} has been a handful this week.`]) }); }
    const v = s.village;
    if (v.candidates.length && v.nextElection - day >= 0 && v.nextElection - day <= 3) {
      const fav = v.candidates.map(alive).filter((c): c is Agent => !!c).sort((x, y) => regard(a, y) - regard(a, x))[0];
      if (fav) out.push({ kind: 'election', personal: true, text: fav.id === a.id ? 'I\'m standing for elder, you know. I\'d be glad of your vote.' : `Election's coming. I'm voting for ${fav.first} ${fav.last}.` });
    }
    if (v.festivalDay >= day && v.festivalDay - day <= 2) out.push({ kind: 'festival', personal: true, text: v.festivalDay === day ? 'Festival tonight! Are you going?' : 'Festival\'s nearly here!' });
    // the spirit: an open prayer, devotion, or scorn (scorn only once there is something to scoff at)
    const praying = s.spirit?.prayers.find((p) => p.agentId === a.id);
    const f = a.faith ?? 0;
    if (praying) out.push({ kind: 'prayer', personal: true, text: { rain: 'I\'ve been praying for rain.', food: 'I\'ve been praying we\'ll have enough to eat.', customers: 'I\'ve been praying for customers.', work: 'I\'ve been praying for work.', love: 'I\'ve been praying about… someone.', comfort: 'I\'ve been praying for some peace.', victory: 'I\'ve been praying the vote goes my way.', vengeance: 'I\'ve been praying someone gets what they deserve.', home: 'I\'ve been praying for a roof over our heads.' }[praying.kind] });
    else if (f >= 75) out.push({ kind: 'faith', text: pick(['I left bread at the old stone for the spirit.', 'The spirit watches over this valley. I\'m sure of it.']) });
    else if (f < 15 && s.events.length && s.spirit && s.spirit.answered > 0) out.push({ kind: 'doubt', text: pick(['Spirits! It\'s all chance, if you ask me.', 'People see miracles in every rain shower.']) });
    // something that happened to them lately, if the listener already knows of it (talk never leaks news)
    for (const mem of a.memories) {
      if (day - mem.day > 4 || mem.weight < 0.4 || mem.about.includes(other.id)) continue;
      if (mem.eventId >= 0 && !other.beliefs.some((b) => b.eventId === mem.eventId)) continue;
      const said = memoryToSpeech(mem.text);
      if (said) { out.push({ kind: mem.valence < 0 ? 'worry' : 'news', personal: true, text: said }); break; }
    }
    const said = recent(a);
    return out.filter((t) => !said.has(gist(t.text)));
  };
  const choose = (list: Topic[]): Topic | null => {
    if (!list.length) return null;
    const personal = list.filter((t) => t.personal);
    if (personal.length && R() < 0.7) return pick(personal);
    const notWeather = list.filter((t) => t.kind !== 'weather');
    return pick(notWeather.length && R() < 0.75 ? notWeather : list);
  };

  /** a reply that fits what was just said, in the listener's own voice */
  const respond = (a: Agent, to: Agent, t: Topic): string => {
    switch (t.kind) {
      case 'weather': return curt(a) ? pick(['Mm.', 'It\'ll pass.']) : pick(['Isn\'t it just.', 'You said it.', 'Ha, true enough.']);
      case 'tired': return curt(a) ? 'That\'s work for you.' : pick(['Put your feet up tonight.', 'Don\'t overdo it, now.']);
      case 'goodwork': return pick(['Glad to hear it.', 'That\'s the way.', 'Long may it last.']);
      case 'idle': return pick(['You\'ve earned it.', 'I\'d trade places with you.']);
      case 'worry': {
        const mine = a.businessId >= 0 ? sim.business(a.businessId) : undefined;
        if (/work|job/.test(t.text) && mine?.open && mine.hiring && mine.id !== to.businessId) { const o = alive(mine.ownerId); return `${mine.name} is hiring. Go and see ${o && o.id !== a.id ? o.first : 'me'}.`; }
        return warm(a) ? pick([`I'm sorry, ${to.first}. Come by if you need anything.`, 'Chin up. It\'ll turn around.']) : worrier(a) ? 'Don\'t. You\'ll get me fretting too.' : curt(a) ? 'Aren\'t we all.' : 'That\'s hard. I hope it eases.';
      }
      case 'prices': return pick(['My purse is feeling it too.', 'It\'s robbery, is what it is.', 'We\'ll all be eating fish soon.']);
      case 'dream': return warm(a) || a.traits.openness > 0.6 ? pick(['You should. I\'d back you.', 'Why not? Stranger things have happened.']) : curt(a) ? 'Dreams don\'t pay for bread.' : 'Maybe one day.';
      case 'wish': return pick(['Don\'t we all.', 'Amen to that.']);
      case 'opinion': {
        if (/firmer hand/.test(t.text)) { const elder = alive(s.village.elderId); return elder && elder.id !== to.id && regard(a, elder) > 20 ? `${elder.first} does well enough by me.` : 'You\'re not wrong.'; }
        return warm(a) ? 'I\'d help, if someone would organise it.' : curt(a) ? 'Charity begins at home.' : 'Maybe so.';
      }
      case 'family': {
        const c = t.about !== undefined ? sim.agent(t.about) : undefined;
        if (c && parentOf(a, c)) return pick(['Takes after you, that one.', `That's our ${c.first}.`]);
        return pick(['They grow up fast.', 'Ha! Sounds about right.', 'Give them my love.']);
      }
      case 'election': {
        const fav = s.village.candidates.map(alive).filter((c): c is Agent => !!c).sort((x, y) => regard(a, y) - regard(a, x))[0];
        const theirs = /voting for (.+)\.$/.exec(t.text)?.[1];
        if (!fav) return 'I haven\'t decided yet.';
        if (fav.id === a.id) return 'You\'ll be voting for me, I hope.';
        if (theirs === `${fav.first} ${fav.last}` || (fav.id === to.id && /standing for elder/.test(t.text))) return 'Same here.';
        return `Really? I'm for ${fav.first} ${fav.last}.`;
      }
      case 'festival': return pick(['Wouldn\'t miss it.', 'If my feet hold out.']);
      case 'prayer': return (a.faith ?? 0) >= 50 ? pick(['Then the spirit will hear you.', 'I\'ll say one for you too.']) : (a.faith ?? 0) < 20 ? pick(['Praying won\'t fix it.', 'Better to roll up your sleeves.']) : 'I hope it\'s listening.';
      case 'faith': return (a.faith ?? 0) >= 50 ? pick(['So do I.', 'It\'s been good to us.']) : (a.faith ?? 0) < 20 ? 'If you say so.' : 'Maybe it does.';
      case 'doubt': return (a.faith ?? 0) >= 50 ? pick(['Tell that to the ones it\'s helped.', 'You\'ll see.']) : (a.faith ?? 0) < 20 ? 'Exactly what I say.' : 'I\'m not so sure.';
      case 'news': return pick(['Good for you.', 'So I hear!', 'I heard. Well done.']);
      default: return pick(['Is that so.', 'Mm, I know what you mean.']);
    }
  };

  /** the listener asks after the teller's life, and gets a true answer */
  const askAbout = (a: Agent, b: Agent): [string, string] | null => {
    const asks: [string, string][] = [];
    const sp = alive(b.spouseId) ?? alive(b.partnerId);
    if (sp && sp.id !== a.id && a.rel[sp.id]) asks.push([`How's ${sp.first}?`, sp.mood > 62 ? `${sp.first}'s well, thank you.` : sp.mood < 40 ? `${sp.first}'s been low lately.` : 'Same as ever.']);
    const biz = b.businessId >= 0 ? sim.business(b.businessId) : undefined;
    if (biz?.open) asks.push([`How's work at ${biz.name}?`, biz.daysLosing >= 3 ? 'Slow. Too slow.' : biz.todaySales > 12 ? 'Busy, thank goodness.' : 'Steady enough.']);
    if (b.occupation === 'unemployed') asks.push(['Any luck finding work?', b.mood < 40 ? 'Not a thing. I\'m starting to worry.' : 'Not yet, but I\'m hopeful.']);
    const kids = b.children.map(alive).filter((c): c is Agent => !!c && age(c) < 13);
    if (kids.length) { const c = pick(kids); asks.push(['And the little ones?', c.mood > 55 ? `${c.first}'s happy as a lark.` : `${c.first}'s been out of sorts.`]); }
    return asks.length ? pick(asks) : null;
  };

  const tod = hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';
  /** greeting and a fitting reply; the reply answers a question only if one was asked */
  const greeting = (a: Agent, b: Agent): [string, string] => {
    const n = call(a, b), m = call(b, a);
    if (couple(a, b)) return [pick([`There you are, ${n}.`, `I was hoping I'd see you, ${n}.`]), pick(['Here I am.', 'Missed you.', 'Hello, you.'])];
    if (tag(a, b) === 'close') return [pick([`${n}! Just the person.`, `Well, if it isn't ${n}!`]), pick([`${m}! What's the news?`, 'Ha! Hello to you too.'])];
    if (tag(a, b) === 'rival' || tag(a, b) === 'enemy') return [`${n}.`, curt(b) ? 'What do you want?' : `${m}.`];
    if (chatty(a)) return [`${tod}, ${n}! How are you keeping?`, curt(b) ? 'Can\'t complain.' : pick(['Keeping well, thanks. And you?', 'Never better!'])];
    return [`${tod}, ${n}.`, curt(b) ? `Mm. ${m}.` : pick([`${m}! Good to see you.`, `${tod}, ${m}.`])];
  };

  // ---- 1. news: the teller passes something on ----
  if (info.news) {
    const ev: SimEvent | undefined = s.events[info.news.eventId];
    const mine = `${T.first} ${T.last}`;
    const own = info.news.claim.includes(mine);
    const claim = own ? stop(info.news.claim).replace(new RegExp(`^${mine}`), 'I').replace(new RegExp(mine, 'g'), 'me') : stop(info.news.claim);
    if (own) say(T, pick([`Did I tell you? ${claim}.`, `You'll have heard, I expect. ${claim}.`]));
    else say(T, chatty(T) ? pick([`Oh, you'll want to hear this. ${claim}!`, `You won't believe it: ${lc(claim)}!`])
      : T.traits.extraversion < 0.35 ? `Heard something. ${claim}.`
        : pick([`Did you hear? ${claim}.`, `Between us… ${claim}.`, `They're saying ${lc(claim)}.`]));
    const subjects = (ev?.actors ?? []).map((id) => sim.agent(id)).filter((c): c is Agent => !!c);
    const aboutMe = ev?.actors.includes(L.id);
    const subj = subjects.find((c) => c.id !== L.id && c.id !== T.id);
    const fond = regard(L, subj);
    const trust = rel(L, T)?.trust ?? 0;
    const kindOf = ev ? (LOVE.has(ev.type) ? 'love' : ev.type === 'death' ? 'death' : FIGHT.has(ev.type) ? 'fight' : NEG.has(ev.type) ? 'bad' : POS.has(ev.type) ? 'good' : 'other') : 'other';
    let r: string;
    if (own) r = kindOf === 'good' || kindOf === 'love' ? pick(['Well done, you!', 'I heard! Congratulations.']) : kindOf === 'bad' ? `I'm sorry, ${T.first}.` : 'So I gather.';
    else if (aboutMe) r = pick(['That\'s me you\'re talking about!', 'Word travels fast, I see.']);
    else if (trust < -15 || (curt(L) && R() < 0.3)) r = pick(['Says who?', 'I\'ll believe it when I see it.']);
    else if (kindOf === 'death') r = fond > 20 ? `Oh no. ${subj ? `${subj.first} was` : 'They were'} a good soul.` : 'May they rest.';
    else if (kindOf === 'love') r = subjects.length >= 2 ? (L.traits.openness > 0.55 ? 'I knew it! I could see it coming.' : 'Well I never!') : 'How lovely.';
    else if (kindOf === 'fight') r = subjects.some((c) => regard(L, c) > 25) ? 'Oh dear. I hope they make it up.' : subjects.some((c) => regard(L, c) < -20) ? 'Ha! I\'d have paid to see that.' : pick(['Those two? Again?', 'Oh dear.']);
    else if (kindOf === 'bad' && subj) r = fond > 25 ? (worrier(L) ? `Oh, poor ${subj.first}. What will ${he(subj)} do?` : `${subj.first}? I'll go and see how ${he(subj)}'s doing.`) : fond < -20 ? pick(['Can\'t say I\'m surprised.', `Serves ${him(subj)} right.`]) : pick(['That\'s a shame.', 'Times are hard.']);
    else if (kindOf === 'bad') r = worrier(L) ? 'That\'s worrying.' : 'That\'s bad news.';
    else if (kindOf === 'good' && subj) r = fond > 25 ? `Good for ${subj.first}! About time.` : fond < -20 ? `${subj.first}? Luck, if you ask me.` : 'Well, that\'s good news.';
    else if (kindOf === 'good') r = 'Well, that\'s good news.';
    else r = pick(['Really?', 'You don\'t say.', 'Fancy that.']);
    say(L, r);
    // where the teller heard it
    const b = T.beliefs.find((x) => x.eventId === info.news!.eventId);
    if (b && !own && R() < 0.75) {
      const src = alive(b.fromId);
      const when = day - b.day <= 0 ? 'today' : day - b.day === 1 ? 'yesterday' : 'the other day';
      say(T, b.source === 'involved' ? 'I was there.' : b.source === 'witnessed' ? 'Saw it with my own eyes.'
        : src && src.id !== L.id ? (b.confidence < 0.55 ? `${src.first} told me ${when}. Or so ${he(src)} says.` : `${src.first} told me ${when}.`)
          : 'Or so they say.');
    }
    if (lines.length === 3 && R() < 0.6) {
      const sp = alive(L.spouseId);
      const happy = kindOf === 'good' || kindOf === 'love';
      say(L, sp && sp.id !== T.id ? `Wait till I tell ${sp.first}.` : happy ? pick(['I must go and congratulate them.', 'That\'s cheered me up.']) : L.traits.honesty > 0.7 ? 'I\'ll keep that to myself, mind.' : 'Well, I\'d best get on.');
    }
    return lines;
  }

  // ---- 2. it turns sour ----
  if (info.mood === 'bad' && (kid(T) || kid(L))) {
    if (kid(T) && kid(L)) { say(T, pick(['You\'re not my friend any more!', 'That\'s mine! Give it back!'])); say(L, pick(['Fine!', 'Is not!'])); say(T, 'I\'m telling!'); }
    else { const [c, grown] = kid(T) ? [T, L] : [L, T]; say(grown, fresh(grown, ['Off with you, now.', 'Mind where you\'re running!', 'Not under my feet, please.'])); say(c, pick(['Sorry!', 'I didn\'t do anything!'])); }
    return lines;
  }
  if (info.mood === 'bad') {
    const grudge = T.memories.find((m) => m.about.includes(L.id) && m.valence < 0);
    const sameTrade = T.businessId >= 0 && L.businessId >= 0 && T.businessId !== L.businessId && sim.business(T.businessId)?.kind === sim.business(L.businessId)?.kind;
    say(T, grudge && /hedge/.test(grudge.text) ? 'Still trampling my hedge, are you?'
      : grudge && /Quarrelled/.test(grudge.text) ? 'Still sore about last time, are you?'
        : grudge && /cut wages|Laid off|unpaid|overcharged|refused/.test(grudge.text) ? `I haven't forgotten what you did, ${L.first}.`
          : sameTrade ? `Stealing my customers again, ${L.first}?`
            : tag(T, L) === 'rival' || tag(T, L) === 'enemy' ? pick(['You again.', `What do you want, ${L.first}?`, 'Oh. It\'s you.'])
              : pick(['Watch where you\'re going.', 'Must you stand right there?', `Not now, ${L.first}.`, 'I\'ve no time for chatter today.']));
    say(L, warm(L) ? pick(['There\'s no need for that tone.', 'Someone got out of bed on the wrong side.']) : pick(['Mind your own business.', 'You would say that.', 'Hmph.', 'Charming as ever.']));
    if (info.argued) { say(T, 'That\'s it. I\'ve had enough of you!'); say(L, curt(L) ? 'Likewise!' : 'Fine. Have it your way!'); }
    else say(T, pick(['Suit yourself.', 'Hmph.', 'I\'ve said what I\'ve said.']));
    return lines;
  }

  // ---- 3. children ----
  if (kid(T) && kid(L)) {
    const opens = ['Race you to the well!', 'Tag! You\'re it!', 'Look, I found a frog!', 'Let\'s play knights!', 'Want to see my secret hideout?'];
    const g = opens.indexOf(fresh(T, opens));
    say(T, opens[g]);
    say(L, ['Wait for me!', 'No fair, I wasn\'t ready!', 'Let me hold it!', 'I\'m the king this time!', 'Yes! Where is it?'][g]);
    say(T, ['Ha! Too slow!', 'Catch me if you can!', 'Gently! It\'s mine.', 'Fine, but I\'m the dragon.', 'Promise not to tell?'][g]);
    return lines;
  }
  if (kid(T) || kid(L)) {
    const [c, grown] = kid(T) ? [T, L] : [L, T];
    if (parentOf(grown, c)) {
      const ask = fresh(c, ['Can I have a honey cake?', 'Can I go down to the lake?', 'I helped all morning!']);
      say(c, `Hello, ${call(c, grown)}!`); say(grown, pick(['Hello, sweetheart. Staying out of trouble?', 'There\'s my little one.']));
      say(c, ask); say(grown, /cake/.test(ask) ? 'After supper.' : /lake/.test(ask) ? 'Not on your own, you can\'t.' : 'That\'s my good helper.');
    } else if (kid(T)) {
      say(c, `Hello, ${grown.first}!`); say(grown, `Hello there, young ${c.first}.`);
      say(c, fresh(c, ['I saw a heron at the lake!', 'I can count to a hundred!', 'Is it true there\'s treasure in the mine?', 'Do you want to see my wobbly tooth?', 'I\'m going to be a fisher when I grow up!']));
      say(grown, pick(['Is that so!', 'Well I never.', 'Off you go now, and mind the river.']));
    } else {
      say(grown, `Hello there, ${c.first}.`); say(c, 'Hello!');
      say(grown, fresh(grown, ['Mind the river, now.', 'Growing taller every day, aren\'t you?', 'Running errands for your folks?', 'Staying out of mischief?']));
      say(c, pick(['I will!', 'Yes!', 'Mostly!']));
    }
    return lines;
  }

  // ---- 4. two versions of the same story ----
  if (R() < 0.45) {
    for (const bt of T.beliefs) {
      const bl = L.beliefs.find((x) => x.eventId === bt.eventId);
      if (!bl || bl.claim === bt.claim || bt.confidence < 0.45 || bl.confidence < 0.45) continue;
      // a hedge ("or so the story goes") is not a different version of events
      const core = (c: string) => stop(c).replace(/^(Apparently|Word is) /i, '').replace(/, (or so the story goes|and it will only get worse)$/, '').toLowerCase();
      if (core(bl.claim).includes(core(bt.claim)) || core(bt.claim).includes(core(bl.claim))) continue;
      const ev = s.events[bt.eventId];
      if (!ev || ev.secret || ev.actors.includes(T.id) || ev.actors.includes(L.id)) continue;
      say(T, pick([`Everyone's talking about it. ${stop(bt.claim)}.`, `Have you heard? ${stop(bt.claim)}.`]));
      say(L, `That's not what I heard. ${stop(bl.claim)}.`);
      say(T, bt.source === 'witnessed' || bt.source === 'involved' ? 'I know what I saw.' : curt(T) ? 'Believe what you like.' : 'Well, someone\'s got it wrong.');
      return lines;
    }
  }

  // ---- 5. catching up ----
  const [hi, back] = greeting(T, L);
  say(T, hi); say(L, back);
  const t1 = choose(topics(T, L));
  const q = R() < 0.4 ? askAbout(L, T) : null;
  if (q) { say(L, q[0]); say(T, q[1]); }
  else if (t1) { say(T, t1.text); say(L, respond(L, T, t1)); }
  if (lines.length < 5 && R() < 0.55) {
    const t2 = choose(topics(L, T).filter((t) => t.kind !== t1?.kind));
    if (t2) { say(L, t2.text); say(T, respond(T, L, t2)); }
  }
  if (couple(T, L) && lines.length < 6) say(L, pick(['See you at supper.', 'Don\'t work too hard.']));
  return lines.slice(0, 6);
}

const VERB_FIRST = /^(Came|Danced|Lost|Won|Arrived|Became|Bought|Closed|Found|Helped|Invented|Married|Opened|Quarrelled|Said|Took over|Went|Was)\b/;
/** "Lost work when the mill closed" → "I lost work when the mill closed." Private or criminal memories are never said aloud. */
export function memoryToSpeech(t: string): string {
  if (/treasury|Fell for|Turned down|said no|Parted ways|Saw .* pocket/.test(t)) return '';
  if (/^Still angry at (\w+) about the hedge/.test(t)) return t.replace(/^Still angry at (\w+) about the hedge.*/, "I'm still cross with $1 about the hedge.");
  if (/^Laid off by /.test(t)) return t.replace(/^Laid off by (.+)$/, 'I was laid off by $1.');
  if (/^Mourned /.test(t)) return t.replace(/^Mourned (.+)$/, 'I still miss $1.');
  if (/^Welcomed /.test(t)) return t.replace(/^Welcomed (.+)$/, 'We welcomed little $1 into the world.');
  if (/^Became close with /.test(t)) return t.replace(/^Became close with (.+)$/, '$1 and I have become good friends.');
  if (/^Turned away by /.test(t)) return t.replace(/^Turned away by (.+)$/, '$1 turned me away.');
  if (VERB_FIRST.test(t)) return 'I ' + t.charAt(0).toLowerCase() + t.slice(1) + '.';
  return /^[A-Z][a-z]+ (helped|cut|refused|accused)\b/.test(t) ? t + '.' : '';
}
