// Every word and place in the journey. Lines marked PLACEHOLDER are waiting for Jacob.

export type Place = { name: string; lat: number; lng: number };

export const BOULDER: Place = { name: 'Boulder', lat: 40.01, lng: -105.27 };
export const INDIA: Place = { name: 'India', lat: 21.5, lng: 78.5 }; // PLACEHOLDER: where was the retreat?
export const NEPAL: Place = { name: 'Nepal', lat: 28.6, lng: 83.8 };
export const PARIS: Place = { name: 'Paris', lat: 48.86, lng: 2.35 };

// Countries use a representative city until the real ones are filled in. Order is PLACEHOLDER.
export const HOPS: Place[] = [
  { name: 'Poland', lat: 52.23, lng: 21.01 },
  { name: 'Czechia', lat: 50.08, lng: 14.44 },
  { name: 'France', lat: 45.76, lng: 4.84 },
  { name: 'Turkey', lat: 41.01, lng: 28.98 },
  { name: 'Costa Rica', lat: 9.93, lng: -84.08 },
  { name: 'Rio', lat: -22.91, lng: -43.17 },
  { name: 'Buenos Aires', lat: -34.6, lng: -58.38 },
  { name: 'Spain', lat: 40.42, lng: -3.7 },
  { name: 'Sweden', lat: 59.33, lng: 18.07 },
  { name: 'Amsterdam', lat: 52.37, lng: 4.9 },
  { name: 'Copenhagen', lat: 55.68, lng: 12.57 },
  { name: 'Italy', lat: 41.9, lng: 12.5 },
  { name: 'Sardegna', lat: 40.1, lng: 9.1 },
];

/** Acts, in story units. Neighbours overlap; the overlap is the cloud. */
export const ACTS = {
  globeOut: [0, 5.4],
  silence: [4.8, 10],
  annapurna: [9.4, 15],
  globeHops: [14.4, 25],
  paris: [24.4, 37],
  globeHome: [36.4, 39.4],
  ski: [38.8, 46],
  globeEnd: [45.4, 48.5],
} as const;
export const END = 48.5;

export const hopT = (i: number) => 15.8 + i * 0.5;
export const SPIN: [number, number] = [22.3, 23.6];

export type Beat = {
  at: [number, number];
  pos: 'low-left' | 'left' | 'right' | 'top-left' | 'center' | 'low-right';
  ink?: 'dark';
  title: string;
  body?: string;
  size?: 'mid';
  id?: string;
};

export const BEATS: Beat[] = [
  { at: [-2, 1.2], pos: 'low-left', title: "I'm Jacob. This starts in Boulder.", body: 'Scroll to leave.' },
  { at: [1.9, 3.7], pos: 'left', title: 'When I was 18, I went on a trip by myself.' },
  { at: [3.8, 5.0], pos: 'left', title: 'First, India.' },
  { at: [5.6, 6.9], pos: 'top-left', title: 'Ten days of silence.', body: 'Stop scrolling for a moment.' },
  { at: [10.1, 11.7], pos: 'top-left', ink: 'dark', title: 'Then Nepal, and the trails around Annapurna.' },
  { at: [12.6, 14.1], pos: 'low-left', size: 'mid', title: 'Placeholder: what you remember from the trail.' },
  { at: [14.9, 15.6], pos: 'left', title: "I haven't stopped since." },
  { at: [23.8, 24.7], pos: 'left', title: 'Then I stayed for a year.' },
  { at: [25.6, 27.6], pos: 'top-left', ink: 'dark', title: 'Paris.' },
  { at: [29.7, 31.2], pos: 'low-left', size: 'mid', title: 'I studied at Sciences Po.', body: 'Placeholder: what you studied, and what stuck.' },
  { at: [35.5, 36.7], pos: 'low-left', size: 'mid', title: '3 rue Charles Nodier. This was my window.' },
  { at: [37.3, 38.8], pos: 'left', title: 'Then home.' },
  { at: [39.8, 41.4], pos: 'top-left', ink: 'dark', title: 'Home means skiing.', body: 'Move to steer.' },
];
