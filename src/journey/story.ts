// Every word and place in the journey. Lines marked PLACEHOLDER are waiting for Jacob.

export type Place = { name: string; lat: number; lng: number };

export const BOULDER: Place = { name: 'Boulder', lat: 40.01, lng: -105.27 };
export const INDIA: Place = { name: 'India', lat: 21.5, lng: 78.5 }; // PLACEHOLDER: where was the retreat?
export const NEPAL: Place = { name: 'Nepal', lat: 28.6, lng: 83.8 };
export const PARIS: Place = { name: 'Paris', lat: 48.86, lng: 2.35 };

// One pin per country, near its middle. Order is PLACEHOLDER.
export const HOPS: Place[] = [
  { name: 'Poland', lat: 52.1, lng: 19.4 },
  { name: 'Czechia', lat: 49.8, lng: 15.5 },
  { name: 'France', lat: 46.6, lng: 2.4 },
  { name: 'Turkey', lat: 39, lng: 35.2 },
  { name: 'Costa Rica', lat: 9.9, lng: -84.1 },
  { name: 'Brazil', lat: -11, lng: -52 },
  { name: 'Argentina', lat: -35.4, lng: -65.2 },
  { name: 'Spain', lat: 40.2, lng: -3.7 },
  { name: 'Sweden', lat: 62, lng: 15.5 },
  { name: 'Netherlands', lat: 52.2, lng: 5.5 },
  { name: 'Denmark', lat: 56, lng: 9.4 },
  { name: 'Italy', lat: 42.8, lng: 12.5 },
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
  moon: [45.4, 51.4],
  globeEnd: [50.8, 54],
} as const;
export const END = ACTS.globeEnd[1];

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
  { at: [1.7, 4.9], pos: 'left', size: 'mid', title: 'After graduating high school, I decided I wanted to see more of the world, so I went to India.' },
  { at: [5.6, 7.4], pos: 'top-left', size: 'mid', title: 'Ten days of silence.', body: 'I went to do a 10-day silent Vipassana retreat. Stop scrolling for a moment.' },
  { at: [10.1, 11.7], pos: 'top-left', ink: 'dark', title: 'Then Nepal, and the trails around Annapurna.' },
  { at: [12.6, 14.1], pos: 'low-left', size: 'mid', title: 'Placeholder: what you remember from the trail.' },
  { at: [14.9, 15.6], pos: 'left', title: "I haven't stopped since." },
  { at: [23.8, 24.7], pos: 'left', title: 'Then I stayed for a year.' },
  { at: [25.6, 27.6], pos: 'top-left', ink: 'dark', title: 'Paris.' },
  { at: [29.7, 31.2], pos: 'low-left', size: 'mid', title: 'I studied at SciencesPo.', body: 'Placeholder: what you studied, and what stuck.' },
  { at: [35.5, 36.7], pos: 'low-left', size: 'mid', title: '3 rue Charles Nodier. This was my window.' },
  { at: [37.3, 38.8], pos: 'left', title: 'Then home.' },
  { at: [39.8, 41.4], pos: 'top-left', ink: 'dark', title: 'Home means skiing.', body: 'Move to steer.' },
  { at: [45.9, 47.4], pos: 'top-left', size: 'mid', title: 'Some of my work goes a little further.' },
];
