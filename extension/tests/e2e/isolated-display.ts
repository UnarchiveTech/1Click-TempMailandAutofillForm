import { type ChildProcess, spawn } from 'node:child_process';

/** X selections, including CLIPBOARD, are private to an X server. */
export async function startIsolatedDisplay(): Promise<{
  display: string;
  close: () => Promise<void>;
}> {
  const child = spawn(
    'Xvfb',
    ['-displayfd', '3', '-screen', '0', '1280x1024x24', '-nolisten', 'tcp'],
    {
      stdio: ['ignore', 'ignore', 'ignore', 'pipe'],
    }
  );
  try {
    const display = await new Promise<string>((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('Xvfb did not start')), 10_000);
      const fail = (error: Error) => {
        clearTimeout(timer);
        reject(error);
      };
      child.once('error', fail);
      child.once('exit', (code) => fail(new Error(`Xvfb exited before startup (${code})`)));
      const pipe = child.stdio[3];
      if (!pipe || !('on' in pipe)) return fail(new Error('Xvfb display pipe unavailable'));
      pipe.on('data', (chunk: Buffer) => {
        output += chunk.toString();
        if (!output.includes('\n')) return;
        clearTimeout(timer);
        const number = output.trim();
        if (!/^\d+$/.test(number)) return reject(new Error('Xvfb returned an invalid display'));
        resolve(`:${number}`);
      });
    });
    return { display, close: () => stopDisplay(child) };
  } catch (error) {
    await stopDisplay(child);
    throw error;
  }
}

async function stopDisplay(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve();
    }, 5_000);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    child.once('exit', done);
    child.once('error', done);
    if (!child.kill('SIGTERM')) done();
  });
}
