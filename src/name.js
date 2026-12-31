// The app's name, in this one place. A new name is this one line.
export const APP_NAME = 'No Nonsense Cal';
// For file names.
export const fileName = (what, ext) => `${APP_NAME.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${what}.${ext}`;
