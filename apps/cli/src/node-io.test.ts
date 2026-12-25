import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { nodeIo, openerFor } from './node-io';

// The real loopback server (sign-in's callback). A browser keeps a preconnected or keep-alive socket open to
// it after the callback; closing must end those too, or the command never exits until the tab is closed.
describe('the loopback server', () => {
  it('ends open connections when closed, so the process can exit', async () => {
    const loopback = await nodeIo().listenLoopback();
    const idle = connect(loopback.port, '127.0.0.1');
    // The server ends it by destroying the socket, which the client may see as a reset: expected.
    idle.on('error', () => {});
    await new Promise<void>((resolve) => idle.once('connect', () => resolve()));
    const ended = new Promise<void>((resolve) => idle.once('close', () => resolve()));
    // Closing destroys the connection, which this end may see as a reset: that is the ending, not a failure.
    idle.on('error', () => {});

    loopback.close();

    await expect(ended).resolves.toBeUndefined();
  });
});

// A process manager stops a long command (`sync --watch`) with SIGTERM as often as with SIGINT; both end it cleanly.
describe('interrupts', () => {
  it.each(['SIGINT', 'SIGTERM'] as const)('hears %s, once, until released', (signal) => {
    let heard = 0;
    const release = nodeIo().onInterrupt(() => void heard++);

    process.emit(signal);
    process.emit(signal);
    release();

    expect(heard).toBe(1);
    expect(process.listenerCount('SIGINT') + process.listenerCount('SIGTERM')).toBe(0);
  });
});

// Opening the sign-in URL (CLI34): never through a shell, so `&` in the query is a character, not a command.
describe('openerFor', () => {
  const url = 'https://docs.nu/oauth/authorize?a=1&b=2&calc.exe';

  it('hands Windows the URL as one rundll32 argument, never cmd', () => {
    expect(openerFor('win32', url)).toEqual(['rundll32', ['url.dll,FileProtocolHandler', url]]);
  });

  it('uses open on macOS and xdg-open elsewhere', () => {
    expect(openerFor('darwin', url)).toEqual(['open', [url]]);
    expect(openerFor('linux', url)).toEqual(['xdg-open', [url]]);
  });

  it('opens nothing that is not an http(s) URL', () => {
    expect(openerFor('win32', 'file:///C:/Windows/System32/calc.exe')).toBeNull();
    expect(openerFor('linux', '--help')).toBeNull();
  });
});

// A folder others write too (a shared cache) can hold a read-only stand-in at the path, or a link at the name beside it.
describe('writing a file', () => {
  const inFolder = async (work: (dir: string) => Promise<void>) => {
    const dir = await mkdtemp(`${tmpdir()}/livedoc-cli-`);
    try {
      await work(dir);
    } finally {
      await rm(dir, { recursive: true });
    }
  };

  it('replaces it whole, with the mode it is given', () =>
    inFolder(async (dir) => {
      const { files } = nodeIo();
      await files.write(`${dir}/a/one.json`, 'old');
      await files.write(`${dir}/a/one.json`, 'new', 0o600);
      await files.writeBytes(`${dir}/a/two`, new Uint8Array([1, 2]));
      expect(await files.read(`${dir}/a/one.json`)).toBe('new');
      expect(await files.mode(`${dir}/a/one.json`)).toBe(0o600);
      expect([...(await files.readBytes(`${dir}/a/two`))!]).toEqual([1, 2]);
      expect(await readdir(`${dir}/a`)).toEqual(['one.json', 'two']);
    }));

  it('leaves nothing beside it when it cannot', () =>
    inFolder(async (dir) => {
      const { files } = nodeIo();
      await mkdir(`${dir}/taken/by-a-folder`, { recursive: true });
      await expect(files.write(`${dir}/taken`, 'text')).rejects.toThrow();
      await expect(files.writeBytes(`${dir}/taken`, new Uint8Array([1]))).rejects.toThrow();
      expect(await readdir(dir)).toEqual(['taken']);
    }));

  it('writes through no link that waits at a name beside it', () =>
    inFolder(async (dir) => {
      await writeFile(`${dir}/theirs`, 'untouched');
      await symlink('theirs', `${dir}/one.json.${process.pid}.tmp`);
      await nodeIo().files.write(`${dir}/one.json`, 'text');
      expect(await readFile(`${dir}/theirs`, 'utf8')).toBe('untouched');
      expect(await readFile(`${dir}/one.json`, 'utf8')).toBe('text');
    }));
});

// `spreadsheet import` reads a file's size before its bytes; a directory or nothing there is no file.
describe('a file’s bytes', () => {
  it('reads its size and bytes, and null for no file', async () => {
    const dir = await mkdtemp(`${tmpdir()}/livedoc-cli-`);
    await writeFile(`${dir}/a.csv`, 'a,b\n');
    const { files } = nodeIo();
    expect(await files.size(`${dir}/a.csv`)).toBe(4);
    expect([...(await files.readBytes(`${dir}/a.csv`))!]).toEqual([97, 44, 98, 10]);
    expect(await files.size(dir)).toBeNull();
    expect(await files.size(`${dir}/none`)).toBeNull();
    expect(await files.readBytes(`${dir}/none`)).toBeNull();
    await rm(dir, { recursive: true });
  });
});
