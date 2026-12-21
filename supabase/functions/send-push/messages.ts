// Only a deliberately composed garden message includes free text. Game events
// never include memory text, wishes or song titles.

export type PushKind =
  | 'planted' | 'watered' | 'bloom_ready' | 'bloom_opened' | 'gift_hidden' | 'gift_found'
  | 'song_waiting' | 'song_played' | 'wish' | 'purchase' | 'test' | 'garden_message' | 'caretaker_sign_in';

export type Notice = {
  title: string;
  body: string;
  /** Notices with the same tag replace each other on the phone, so a burst shows once. */
  tag: string;
  /** Where a tap opens the garden. */
  url: string;
  /** Seconds a push service keeps trying to reach a phone that is offline. */
  ttl: number;
  urgency: 'low' | 'normal' | 'high';
};

type Payload = { flower?: unknown; seed?: unknown; gift?: unknown; gift_id?: unknown; item?: unknown; by?: unknown; title?: unknown; body?: unknown };

const name = (value: unknown, fallback: string) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 60) : fallback;
const id = (value: unknown) =>
  typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value) ? value : null;
const lower = (value: string) => value.charAt(0).toLowerCase() + value.slice(1);

export function noticeFor(kind: string, payload: Payload = {}): Notice {
  const flower = lower(name(payload.flower, 'Flower'));
  const seed = id(payload.seed);
  const flowerUrl = seed ? `/?open=flower:${seed}` : '/';
  const day = 24 * 60 * 60;
  switch (kind as PushKind) {
    case 'caretaker_sign_in':
      return { title: 'LoveGarden', body: 'Mehezad signed in to the garden.', tag: 'caretaker_sign_in', url: '/', ttl: 10 * 60, urgency: 'normal' };
    case 'garden_message':
      return {
        title: typeof payload.title === 'string' ? payload.title : 'LoveGarden',
        body: typeof payload.body === 'string' ? payload.body : '',
        tag: 'garden_message', url: '/', ttl: day, urgency: 'normal',
      };
    case 'planted':
      return { title: '🌱 Labib planted a flower for you', body: `A ${flower} is waiting for water.`, tag: 'planted', url: flowerUrl, ttl: day, urgency: 'normal' };
    case 'watered':
      return { title: '💧 Mehezad watered your flower', body: `Your ${flower} has started to grow.`, tag: 'watered', url: flowerUrl, ttl: day, urgency: 'low' };
    case 'bloom_ready':
      return { title: '🌸 A bloom is ready to open', body: `The ${flower} is waiting for you.`, tag: 'bloom_ready', url: flowerUrl, ttl: day, urgency: 'normal' };
    case 'bloom_opened':
      return { title: '💌 Mehezad opened your flower', body: `Your ${flower} bloomed and its memory was found.`, tag: 'bloom_opened', url: flowerUrl, ttl: day, urgency: 'normal' };
    case 'gift_hidden':
      return { title: '🎁 Labib hid a gift for you', body: 'Somewhere in the garden, a surprise is waiting.', tag: 'gift_hidden', url: '/', ttl: day, urgency: 'normal' };
    case 'gift_found':
      return { title: '🎁 Mehezad found your gift', body: `Your ${lower(name(payload.gift, 'gift'))} was found.`, tag: 'gift_found', url: '/', ttl: day, urgency: 'normal' };
    case 'song_waiting':
      return { title: '🎶 A song is waiting in the boombox', body: 'Labib left you a song.', tag: 'song_waiting', url: '/', ttl: day, urgency: 'normal' };
    case 'song_played':
      return { title: '🎶 Mehezad played your song', body: 'Your song was heard in the garden.', tag: 'song_played', url: '/', ttl: day, urgency: 'low' };
    case 'wish': {
      const who = payload.by === 'GARDENER' ? 'Labib' : 'Mehezad';
      return { title: `✨ ${who} made a wish`, body: 'A new wish on the shooting star is in the memory book.', tag: 'wish', url: '/', ttl: day, urgency: 'normal' };
    }
    case 'purchase':
      return { title: '🛍️ Mehezad bought something', body: `${name(payload.item, 'Something new')} is now in the garden collection.`, tag: 'purchase', url: '/', ttl: day, urgency: 'low' };
    case 'test':
      return { title: '🌼 Notifications are on', body: 'This is how LoveGarden will let you know.', tag: 'test', url: '/', ttl: 10 * 60, urgency: 'high' };
    default:
      return { title: 'LoveGarden', body: 'Something new happened in the garden.', tag: 'garden', url: '/', ttl: day, urgency: 'normal' };
  }
}
