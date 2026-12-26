import { describe, expect, it, vi } from 'vitest';

import { LateTarget } from './late-target';

describe('まだ表示されていない部品への依頼', () => {
  it('部品が表示される前に頼むと、表示された時点で 1 回だけ届く', () => {
    const target = new LateTarget<[string]>();
    const run = vi.fn();

    target.request('a');
    const detach = target.attach(run);
    expect(run.mock.calls).toEqual([['a']]);

    detach();
    target.attach(run);
    expect(run).toHaveBeenCalledOnce();
  });

  it('部品が表示される前に続けて頼むと、最後の依頼だけが届く', () => {
    const target = new LateTarget<[string]>();
    const run = vi.fn();

    target.request('a');
    target.request('b');
    target.attach(run);

    expect(run.mock.calls).toEqual([['b']]);
  });

  it('部品が表示されていれば、すぐに届く', () => {
    const target = new LateTarget<[string]>();
    const run = vi.fn();

    target.attach(run);
    target.request('a');

    expect(run.mock.calls).toEqual([['a']]);
  });

  it('部品が閉じた後の依頼は、次に表示された部品に届く', () => {
    const target = new LateTarget();
    const closed = vi.fn();
    const next = vi.fn();

    target.attach(closed)();
    target.request();
    target.attach(next);

    expect(closed).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });
});
