import { workspace } from './client.js';
import { documents } from './documents.js';
import { medicines } from './medicines.js';

const signOut = workspace.signOut;
const live = Object.assign(workspace, documents, medicines);
live.signOut = async () => {
  await signOut();
  documents.clearPrivateData();
};
export const SOMOY_API = live;
