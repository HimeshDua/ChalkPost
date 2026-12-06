export const avatarKeys = ['owl', 'fox', 'cat', 'frog', 'panda', 'axolotl', 'bunny', 'tiger', 'bear', 'penguin', 'koala', 'dot'] as const
export type AvatarKey = (typeof avatarKeys)[number]
