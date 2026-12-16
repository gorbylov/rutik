// Звук гри: квадратні біпи через Web Audio, перенесені з docs/prototype/snow-game.html.
// Безпечний в Node: до localStorage й AudioContext звертаємось лише всередині try/catch.
export type Sfx = 'crunch' | 'yuck' | 'treat' | 'sit' | 'go' | 'cat' | 'over' | 'record';

const KEY = 'rutik-game-sound';

export function createSound(): { readonly on: boolean; toggle(): boolean; play(name: Sfx): void; unlock(): void } {
	let on = false;
	let ac: AudioContext | null = null;
	try {
		on = localStorage.getItem(KEY) === '1';
	} catch {
		/* сховища немає — лишається вимкнено */
	}

	// Після браузерного автозапуску контекст може бути призупинений (iOS): будимо, відмову ігноруємо.
	function wake() {
		try {
			if (ac && ac.state === 'suspended') void ac.resume().catch(() => {});
		} catch {
			/* звук не критичний */
		}
	}

	function beep(freq: number, dur: number, at = 0) {
		if (!on) return;
		try {
			const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
			const Ctor = w.AudioContext ?? w.webkitAudioContext;
			if (!Ctor) return;
			ac = ac ?? new Ctor();
			wake();
			const o = ac.createOscillator(),
				a = ac.createGain(),
				t0 = ac.currentTime + at;
			o.type = 'square';
			o.frequency.value = freq;
			a.gain.setValueAtTime(0.06, t0);
			a.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
			o.connect(a);
			a.connect(ac.destination);
			o.start(t0);
			o.stop(t0 + dur);
		} catch {
			/* звук не критичний */
		}
	}

	const SFX: Record<Sfx, () => void> = {
		crunch: () => { beep(660, 0.05); beep(880, 0.06, 0.05); },
		yuck: () => { beep(180, 0.12); beep(120, 0.2, 0.1); },
		treat: () => { beep(523, 0.07); beep(659, 0.07, 0.07); beep(784, 0.1, 0.14); },
		sit: () => { beep(300, 0.08); beep(200, 0.16, 0.08); },
		cat: () => { beep(900, 0.06); beep(1200, 0.1, 0.07); },
		go: () => { beep(440, 0.06); beep(660, 0.08, 0.06); },
		over: () => { beep(392, 0.15); beep(330, 0.15, 0.15); beep(262, 0.3, 0.3); },
		record: () => { [523, 659, 784, 1047].forEach((fq, i) => beep(fq, 0.1, i * 0.1)); }
	};

	return {
		get on() {
			return on;
		},
		toggle() {
			on = !on;
			try {
				localStorage.setItem(KEY, on ? '1' : '0');
			} catch {
				/* не збереглося — діє до перезавантаження */
			}
			beep(660, 0.06);
			return on;
		},
		play(name) {
			SFX[name]();
		},
		// Виклик із дотику користувача: створює контекст і будить його, щоб біпи з циклу кадрів були чутні.
		unlock() {
			if (!on) return;
			try {
				const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
				const Ctor = w.AudioContext ?? w.webkitAudioContext;
				if (Ctor) ac = ac ?? new Ctor();
			} catch {
				/* звук не критичний */
			}
			wake();
		}
	};
}
