export const MUSIC_PLAYER_COMMAND_EVENT = "music-player-command";
export const MUSIC_PLAYER_STATE_EVENT = "music-player-state-change";
export const MUSIC_PLAYER_PANEL_TRANSITION_MS = 420;

type MusicPlayerCommandWindow = Window & {
	__musicPlayerCommandSubscribers?: number;
	__musicPlayerPendingCommands?: MusicPlayerCommand[];
};

export function dispatchMusicPlayerCommand(command: MusicPlayerCommand): void {
	if (typeof window === "undefined") return;
	const commandWindow = window as MusicPlayerCommandWindow;
	if (!commandWindow.__musicPlayerCommandSubscribers) {
		(commandWindow.__musicPlayerPendingCommands ??= []).push(command);
		return;
	}
	window.dispatchEvent(
		new CustomEvent<MusicPlayerCommand>(MUSIC_PLAYER_COMMAND_EVENT, {
			detail: command,
		}),
	);
}

export function subscribeMusicPlayerCommands(
	handler: (command: MusicPlayerCommand) => void,
): () => void {
	const commandWindow = window as MusicPlayerCommandWindow;
	const listener = (event: Event) => {
		const command = (event as CustomEvent<MusicPlayerCommand>).detail;
		if (command) handler(command);
	};
	window.addEventListener(MUSIC_PLAYER_COMMAND_EVENT, listener);
	commandWindow.__musicPlayerCommandSubscribers =
		(commandWindow.__musicPlayerCommandSubscribers ?? 0) + 1;

	// client:idle hydration 前的按钮操作先排队，在播放器恢复本地状态后回放。
	const pending = commandWindow.__musicPlayerPendingCommands ?? [];
	delete commandWindow.__musicPlayerPendingCommands;
	for (const command of pending) handler(command);

	return () => {
		window.removeEventListener(MUSIC_PLAYER_COMMAND_EVENT, listener);
		const subscribers = commandWindow.__musicPlayerCommandSubscribers ?? 0;
		if (subscribers <= 1) {
			delete commandWindow.__musicPlayerCommandSubscribers;
		} else {
			commandWindow.__musicPlayerCommandSubscribers = subscribers - 1;
		}
	};
}

export function musicPlayerPanelEasing(t: number): number {
	return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export type MusicPlayerCommand = {
	type: "set-visibility";
	visible: boolean;
};

export type MusicPlayerUiState = {
	isExpanded: boolean;
	isLoading: boolean;
	isPlaying: boolean;
	isVisible: boolean;
};
