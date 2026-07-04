declare module 'howler' {
	export const Howler: {
		ctx?: AudioContext;
	};

	export class Howl {
		constructor(options: { src: string[]; preload?: boolean; volume?: number; html5?: boolean });
		load(): Howl;
		state(): 'unloaded' | 'loading' | 'loaded';
		on(event: string, listener: (...args: unknown[]) => void): Howl;
		once(event: string, listener: (...args: unknown[]) => void): Howl;
		off(event: string, listener?: (...args: unknown[]) => void): Howl;
		play(id?: number): number;
		pause(id?: number): void;
		stop(id?: number): void;
		playing(id?: number): boolean;
		seek(): number;
		seek(position: number, id?: number): number;
		volume(): number;
		volume(volume: number, id?: number): Howl;
		unload(): null;
	}
}
