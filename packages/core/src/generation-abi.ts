/**
 * Version of Kiln's own generation semantics. It is part of every generation input key, so
 * raising it invalidates every cached desired state and every sealed fingerprint.
 *
 * Raise it with any change to the core that can alter the desired artifacts or the owned roots
 * of unchanged inputs. Nothing detects such a change: function bodies are not hashed.
 */
export const KILN_GENERATION_ABI = 1;
