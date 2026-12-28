import { deleteDB, openDB, type IDBPDatabase } from 'idb';

/** Second copy of the app's files, kept in case the browser empties the cache. */
export interface FileBackup {
  get(build: string, url: string): Promise<Response | undefined>;
  put(build: string, url: string, response: Response): Promise<void>;
  urls(build: string): Promise<string[]>;
  builds(): Promise<string[]>;
  delete(build: string): Promise<void>;
}

const DB_NAME = 'caloreo-files';
const STORE = 'files';

interface SavedFile {
  type: string;
  body: ArrayBuffer;
}

/** Kept apart from the diary's database, so nothing here can touch the user's data. */
export class IdbFileBackup implements FileBackup {
  private db: Promise<IDBPDatabase> | null = null;

  private open(): Promise<IDBPDatabase> {
    const forget = () => (this.db = null);
    this.db ??= openDB(DB_NAME, 1, {
      upgrade: (db) => void db.createObjectStore(STORE),
      terminated: forget,
    }).catch((e) => {
      forget();
      throw e;
    });
    return this.db;
  }

  async get(build: string, url: string): Promise<Response | undefined> {
    const file = (await (await this.open()).get(STORE, [build, url])) as SavedFile | undefined;
    return file && new Response(file.body, { headers: { 'content-type': file.type } });
  }

  async put(build: string, url: string, response: Response): Promise<void> {
    const type = response.headers.get('content-type') ?? 'application/octet-stream';
    const file: SavedFile = { type, body: await response.arrayBuffer() };
    await (await this.open()).put(STORE, file, [build, url]);
  }

  async urls(build: string): Promise<string[]> {
    return (await this.keys()).filter(([b]) => b === build).map(([, url]) => url);
  }

  async builds(): Promise<string[]> {
    return [...new Set((await this.keys()).map(([b]) => b))];
  }

  async delete(build: string): Promise<void> {
    await (await this.open()).delete(STORE, IDBKeyRange.bound([build], [build, []]));
  }

  private async keys(): Promise<[string, string][]> {
    return (await (await this.open()).getAllKeys(STORE)) as [string, string][];
  }

  /** Only for tests. */
  async destroy(): Promise<void> {
    (await this.db)?.close();
    this.db = null;
    await deleteDB(DB_NAME);
  }
}
