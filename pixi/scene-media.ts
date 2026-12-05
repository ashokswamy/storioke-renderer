import { getAssetProfile } from './runtime';

type BuilderWindow = Window & { __STORIOKE_BUILDER__?: boolean };

/**
 * Matches colocated scene media paths under `src/content/stories/`:
 *   `<story>/(spine|hub)/<sequence>/scenes/<scene>/media/(images|audio|videos)[/<subpath>]`
 */
const SCENE_MEDIA_RE =
	/^([^/]+)\/(?:spine|hub)\/([^/]+)\/scenes\/([^/]+)\/media\/(images|audio|videos)(?:\/(.*))?$/;

/**
 * Resolves a scene media asset URL for both the Scene Builder dev server and deployed static serving.
 *
 * Deployed layout (path-based, no registry.json):
 *   images → `${baseUrl}/${story}/${sequence}/${scene}/${profile}/${filename}`
 *   audio  → `${baseUrl}/${story}/${sequence}/${scene}/audio/${filename}`
 *   videos → `${baseUrl}/${story}/${sequence}/${scene}/videos/${profile}/${filename}`
 */
export function getSceneMediaUrl(
	baseUrl: string,
	localMediaPath: string,
	localFilename: string,
	deployedPath?: string
): string {
	const cleanLocalPath = localMediaPath.replace(/^\/+|\/+$/g, '');
	const cleanFilename = localFilename.replace(/^\/+/, '');

	if (typeof window !== 'undefined' && (window as BuilderWindow).__STORIOKE_BUILDER__) {
		return `/src/content/stories/${cleanLocalPath}/${cleanFilename}`;
	}

	const cleanBase = baseUrl.replace(/\/+$/, '');
	const match = SCENE_MEDIA_RE.exec(cleanLocalPath);
	if (match) {
		const [, story, sequence, scene, kind, subpath] = match;
		const relFile = subpath ? `${subpath}/${cleanFilename}` : cleanFilename;
		if (kind === 'images') {
			return `${cleanBase}/${story}/${sequence}/${scene}/${getAssetProfile()}/${relFile}`;
		}
		if (kind === 'videos') {
			return `${cleanBase}/${story}/${sequence}/${scene}/videos/${getAssetProfile()}/${relFile}`;
		}
		return `${cleanBase}/${story}/${sequence}/${scene}/${kind}/${relFile}`;
	}

	if (deployedPath) {
		return `${cleanBase}/${deployedPath.replace(/^\/+/, '')}`;
	}
	return `${cleanBase}/${cleanLocalPath}/${cleanFilename}`;
}
