import { workspace } from './client.js';
import { documents } from './documents.js';
import { medicines } from './medicines.js';

export const SOMOY_API = Object.assign(workspace, documents, medicines);
