import { Schema } from "effect";

/** The signed-in person, as the app greets them. */
export const UserProfile = Schema.Struct({ displayName: Schema.String });

export type UserProfile = typeof UserProfile.Type;
