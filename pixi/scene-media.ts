type BuilderWindow = Window & { __STORIOKE_BUILDER__?: boolean };

export function getSceneMediaUrl(
	baseUrl: string,
	localMediaPath: string,
	localFilename: string,
	deployedPath: string
): string {
	if (typeof window !== 'undefined' && (window as BuilderWindow).__STORIOKE_BUILDER__) {
		return `/src/content/stories/${localMediaPath}/${localFilename}`;
	}
	return `${baseUrl}/${deployedPath}`;
}
