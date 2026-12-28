/**
 * @file navigator.js
 * @description Transition Matrix & Command Processor (Pure Domain Core).
 *
 * Implements deterministic navigation transitions across the 3D presentation grid
 * (Section y, Page x, Detour z) and mode boundaries (MAIN vs. DETOUR).
 * Supports configurable wrap policy (`continuousWrap`), vertical memory strategy
 * (`stickyColumn` vs. `sectionMemory`), and pluggable custom command handlers.
 * Pure JavaScript with zero runtime dependencies and zero DOM/CSS/window/document references.
 */

import { getYMax, getXMax, getZMax, isValidCoordinate } from './model.js';
import {
  MODE_MAIN,
  MODE_DETOUR,
  updateCoordinates,
  resetDetourMemory,
  cloneState,
  isValidStateForTopology,
  getLastX,
  getLastZ
} from './state.js';

export const COMMAND_MOVE_LEFT = 'MOVE_LEFT';
export const COMMAND_MOVE_RIGHT = 'MOVE_RIGHT';
export const COMMAND_MOVE_UP = 'MOVE_UP';
export const COMMAND_MOVE_DOWN = 'MOVE_DOWN';
export const COMMAND_ENTER_DETOUR = 'ENTER_DETOUR';
export const COMMAND_EXIT_DETOUR = 'EXIT_DETOUR';
export const COMMAND_RESET_DETOUR_MEMORY = 'RESET_DETOUR_MEMORY';
export const COMMAND_JUMP_START = 'JUMP_START';
export const COMMAND_JUMP_END = 'JUMP_END';
export const COMMAND_NAVIGATE_TO = 'NAVIGATE_TO';
export const COMMAND_TOGGLE_MAP = 'TOGGLE_MAP';
export const COMMAND_TOGGLE_MENU = 'TOGGLE_MENU';
export const COMMAND_TOGGLE_HELP = 'TOGGLE_HELP';
export const COMMAND_NEXT_SLIDE = 'NEXT_SLIDE';
export const COMMAND_JUMP_TOP_ROW = 'JUMP_TOP_ROW';
export const COMMAND_JUMP_BOTTOM_ROW = 'JUMP_BOTTOM_ROW';
export const COMMAND_JUMP_ROW = 'JUMP_ROW';
export const COMMAND_TOGGLE_FULLSCREEN = 'TOGGLE_FULLSCREEN';
export const COMMAND_TOGGLE_HUD = 'TOGGLE_HUD';
export const COMMAND_TOGGLE_ORB = 'TOGGLE_ORB';
export const COMMAND_TOGGLE_LASER = 'TOGGLE_LASER';
export const COMMAND_TOGGLE_TELESTRATOR = 'TOGGLE_TELESTRATOR';
export const COMMAND_CLEAR_TELESTRATOR = 'CLEAR_TELESTRATOR';

/**
 * Frozen map of all built-in navigation and presentation commands.
 */
export const COMMANDS = Object.freeze({
  MOVE_LEFT: COMMAND_MOVE_LEFT,
  MOVE_RIGHT: COMMAND_MOVE_RIGHT,
  MOVE_UP: COMMAND_MOVE_UP,
  MOVE_DOWN: COMMAND_MOVE_DOWN,
  ENTER_DETOUR: COMMAND_ENTER_DETOUR,
  EXIT_DETOUR: COMMAND_EXIT_DETOUR,
  RESET_DETOUR_MEMORY: COMMAND_RESET_DETOUR_MEMORY,
  JUMP_START: COMMAND_JUMP_START,
  JUMP_END: COMMAND_JUMP_END,
  NAVIGATE_TO: COMMAND_NAVIGATE_TO,
  TOGGLE_MAP: COMMAND_TOGGLE_MAP,
  TOGGLE_MENU: COMMAND_TOGGLE_MENU,
  TOGGLE_HELP: COMMAND_TOGGLE_HELP,
  NEXT_SLIDE: COMMAND_NEXT_SLIDE,
  JUMP_TOP_ROW: COMMAND_JUMP_TOP_ROW,
  JUMP_BOTTOM_ROW: COMMAND_JUMP_BOTTOM_ROW,
  JUMP_ROW: COMMAND_JUMP_ROW,
  TOGGLE_FULLSCREEN: COMMAND_TOGGLE_FULLSCREEN,
  TOGGLE_HUD: COMMAND_TOGGLE_HUD,
  TOGGLE_ORB: COMMAND_TOGGLE_ORB,
  TOGGLE_LASER: COMMAND_TOGGLE_LASER,
  TOGGLE_TELESTRATOR: COMMAND_TOGGLE_TELESTRATOR,
  CLEAR_TELESTRATOR: COMMAND_CLEAR_TELESTRATOR
});

const BUILTIN_COMMAND_SET = new Set(Object.values(COMMANDS));

/**
 * Resolves navigation options with safe defaults.
 * @private
 * @param {object} [options={}]
 * @returns {{ continuousWrap: boolean, verticalMemory: 'stickyColumn'|'sectionMemory', customCommands: Map|object|null }}
 */
function resolveNavOptions(options = {}) {
  const nav = options && typeof options === 'object' ? (options.navigation || options) : {};
  const continuousWrap = typeof nav.continuousWrap === 'boolean' ? nav.continuousWrap : true;
  const verticalMemory = nav.verticalMemory === 'sectionMemory' ? 'sectionMemory' : 'stickyColumn';
  const customCommands = options && typeof options === 'object' ? (options.customCommands || null) : null;
  return { continuousWrap, verticalMemory, customCommands };
}

/**
 * Resolves target x coordinate when transitioning vertically to `targetY`.
 * @private
 */
function resolveVerticalTargetX(topology, state, targetY, verticalMemory) {
  const maxX = getXMax(topology, targetY);
  if (verticalMemory === 'sectionMemory') {
    const remembered = getLastX(state, targetY);
    return Math.max(0, Math.min(remembered >= 0 ? remembered : 0, maxX));
  }
  if (state.isStickyEol) {
    return maxX;
  }
  const desired = typeof state.desiredX === 'number' && Number.isFinite(state.desiredX)
    ? state.desiredX
    : state.x;
  return Math.max(0, Math.min(desired, maxX));
}

/**
 * Looks up a registered custom command handler if provided.
 * @private
 */
function findCustomCommandHandler(customCommands, commandType) {
  if (!customCommands) return null;
  if (customCommands instanceof Map) {
    const fn = customCommands.get(commandType);
    return typeof fn === 'function' ? fn : null;
  }
  if (typeof customCommands === 'object' && Object.prototype.hasOwnProperty.call(customCommands, commandType)) {
    const fn = customCommands[commandType];
    return typeof fn === 'function' ? fn : null;
  }
  return null;
}

/**
 * Computes presentation navigation capabilities and boundaries for the given state.
 *
 * @param {object} topology - Immutable deck topology.
 * @param {object} state - Active navigation state.
 * @param {object} [options={}] - Optional navigation configuration ({ continuousWrap }).
 * @returns {Readonly<object>} Frozen capabilities object.
 * @throws {TypeError} If topology or state is missing.
 */
export function computeCapabilities(topology, state, options = {}) {
  if (!topology || typeof topology !== 'object') {
    throw new TypeError('Topology must be a non-null object.');
  }
  if (!state || typeof state !== 'object') {
    throw new TypeError('State must be a non-null object.');
  }

  const { continuousWrap } = resolveNavOptions(options);
  const isDetour = state.mode === MODE_DETOUR;
  const yMax = getYMax(topology);
  const xMax = getXMax(topology, state.y);
  const zMax = getZMax(topology, state.y, state.x);

  const canMoveLeft = isDetour
    ? state.z > 1
    : (state.x > 0 || (continuousWrap && state.y > 0));
  const canMoveRight = isDetour
    ? (zMax > 0 && state.z < zMax)
    : (state.x < xMax || (continuousWrap && state.y < yMax));
  const canMoveUp = isDetour ? false : state.y > 0;
  const canMoveDown = isDetour ? false : (yMax > 0 && state.y < yMax);
  const hasDetour = zMax > 0;
  const detourCount = Math.max(0, zMax);
  const isVerticalLocked = isDetour;

  // Section wrap indicators (only active when continuousWrap is enabled)
  const willWrapNextSection = continuousWrap && !isDetour && state.x >= xMax && state.y < yMax;
  const willWrapPrevSection = continuousWrap && !isDetour && state.x === 0 && state.y > 0;

  // Look-ahead capabilities for adjacent pages within the current section
  const hasDetourLeft = !isDetour && state.x > 0 && getZMax(topology, state.y, state.x - 1) > 0;
  const hasDetourRight = !isDetour && xMax > 0 && state.x < xMax && getZMax(topology, state.y, state.x + 1) > 0;

  return Object.freeze({
    canMoveLeft,
    canMoveRight,
    canMoveUp,
    canMoveDown,
    hasDetour,
    detourCount,
    isVerticalLocked,
    willWrapNextSection,
    willWrapPrevSection,
    hasDetourLeft,
    hasDetourRight
  });
}

/**
 * Builds an immutable outbound state payload combining coordinates, capabilities,
 * and any transient feedback flags.
 * Note: Feedback flags are spread before core fields so they can never overwrite
 * coordinates, mode, or capabilities.
 *
 * @param {object} topology - Immutable deck topology.
 * @param {object} state - Active navigation state.
 * @param {object} [feedback={}] - Optional feedback flags.
 * @param {object} [options={}] - Optional navigation configuration.
 * @returns {Readonly<object>} Frozen state snapshot payload.
 */
function deepFreezeValue(val) {
  if (val === null || typeof val !== 'object') return val;
  if (Object.isFrozen(val)) return val;
  Object.freeze(val);
  for (const key of Object.keys(val)) {
    deepFreezeValue(val[key]);
  }
  return val;
}

export function buildStatePayload(topology, state, feedback = {}, options = {}) {
  const capabilities = computeCapabilities(topology, state, options);
  const frozenFeedback = deepFreezeValue({ ...feedback });

  return Object.freeze({
    ...frozenFeedback,
    y: state.y,
    x: state.x,
    z: state.z,
    mode: state.mode,
    desiredX: state.desiredX !== undefined ? state.desiredX : state.x,
    isStickyEol: Boolean(state.isStickyEol),
    ...capabilities,
    capabilities,
    feedback: frozenFeedback
  });
}

/**
 * Deterministically processes an abstract navigation command against the current state.
 *
 * @param {object} topology - Immutable deck topology.
 * @param {object} currentState - Active navigation state.
 * @param {string|{type: string}} command - Command string or command object with `type`.
 * @param {object} [options={}] - Optional navigation options (`continuousWrap`, `verticalMemory`, `customCommands`).
 * @returns {Readonly<{state: object, payload: object, feedback: object}>}
 * @throws {TypeError} If topology or currentState is missing, or command is unknown.
 */
export function processCommand(topology, currentState, command, options = {}) {
  if (!topology || typeof topology !== 'object') {
    throw new TypeError('Topology must be a non-null object.');
  }
  if (!currentState || typeof currentState !== 'object') {
    throw new TypeError('Current state must be a non-null object.');
  }

  const { continuousWrap, verticalMemory, customCommands } = resolveNavOptions(options);
  const commandType = (typeof command === 'object' && command !== null) ? command.type : command;

  const customHandler = typeof commandType === 'string'
    ? findCustomCommandHandler(customCommands, commandType)
    : null;

  if (typeof commandType !== 'string' || (!BUILTIN_COMMAND_SET.has(commandType) && !customHandler)) {
    throw new TypeError(`Unknown navigation command: ${JSON.stringify(command)}`);
  }

  let nextState = currentState;
  let feedback = {};

  if (customHandler) {
    const customRes = customHandler(topology, currentState, command) || {};
    if (customRes.state) {
      if (!isValidStateForTopology(topology, customRes.state)) {
        throw new RangeError(`Custom command "${commandType}" returned an invalid state for the deck topology.`);
      }
      nextState = Object.isFrozen(customRes.state) ? customRes.state : cloneState(customRes.state);
    }
    if (customRes.feedback && typeof customRes.feedback === 'object') {
      feedback = { ...customRes.feedback };
    }
    const payload = buildStatePayload(topology, nextState, feedback, options);
    return Object.freeze({ state: nextState, payload, feedback: payload.feedback });
  }

  const isDetour = currentState.mode === MODE_DETOUR;

  switch (commandType) {
    case COMMAND_MOVE_RIGHT: {
      if (!isDetour) {
        const xMax = getXMax(topology, currentState.y);
        if (currentState.x < xMax) {
          nextState = updateCoordinates(currentState, {
            y: currentState.y,
            x: currentState.x + 1,
            z: 0,
            desiredX: currentState.x + 1,
            isStickyEol: false
          }, topology);
        } else if (continuousWrap) {
          const yMax = getYMax(topology);
          if (currentState.y < yMax) {
            nextState = updateCoordinates(currentState, {
              y: currentState.y + 1,
              x: 0,
              z: 0,
              desiredX: 0,
              isStickyEol: false
            }, topology);
          }
        }
      } else {
        const zMax = getZMax(topology, currentState.y, currentState.x);
        if (currentState.z < zMax) {
          nextState = updateCoordinates(currentState, currentState.y, currentState.x, currentState.z + 1, topology);
        }
      }
      break;
    }

    case COMMAND_MOVE_LEFT: {
      if (!isDetour) {
        if (currentState.x > 0) {
          nextState = updateCoordinates(currentState, {
            y: currentState.y,
            x: currentState.x - 1,
            z: 0,
            desiredX: currentState.x - 1,
            isStickyEol: false
          }, topology);
        } else if (continuousWrap && currentState.y > 0) {
          const prevY = currentState.y - 1;
          const prevXMax = getXMax(topology, prevY);
          nextState = updateCoordinates(currentState, {
            y: prevY,
            x: prevXMax,
            z: 0,
            desiredX: prevXMax,
            isStickyEol: false
          }, topology);
        }
      } else {
        if (currentState.z > 1) {
          nextState = updateCoordinates(currentState, currentState.y, currentState.x, currentState.z - 1, topology);
        }
      }
      break;
    }

    case COMMAND_MOVE_DOWN: {
      if (!isDetour) {
        const yMax = getYMax(topology);
        if (currentState.y < yMax) {
          const newY = currentState.y + 1;
          const targetX = resolveVerticalTargetX(topology, currentState, newY, verticalMemory);
          nextState = updateCoordinates(currentState, {
            y: newY,
            x: targetX,
            z: 0,
            desiredX: verticalMemory === 'sectionMemory' ? targetX : currentState.desiredX,
            isStickyEol: verticalMemory === 'sectionMemory' ? false : currentState.isStickyEol
          }, topology);
        }
      } else {
        feedback = { verticalLockedAttempt: true };
      }
      break;
    }

    case COMMAND_MOVE_UP: {
      if (!isDetour) {
        if (currentState.y > 0) {
          const newY = currentState.y - 1;
          const targetX = resolveVerticalTargetX(topology, currentState, newY, verticalMemory);
          nextState = updateCoordinates(currentState, {
            y: newY,
            x: targetX,
            z: 0,
            desiredX: verticalMemory === 'sectionMemory' ? targetX : currentState.desiredX,
            isStickyEol: verticalMemory === 'sectionMemory' ? false : currentState.isStickyEol
          }, topology);
        }
      } else {
        feedback = { verticalLockedAttempt: true };
      }
      break;
    }

    case COMMAND_ENTER_DETOUR: {
      if (!isDetour) {
        const zMax = getZMax(topology, currentState.y, currentState.x);
        if (zMax > 0) {
          const shouldReset = typeof command === 'object' && command !== null && command.reset === true;
          const rememberedZ = shouldReset ? 1 : getLastZ(currentState, currentState.y, currentState.x);
          const targetZ = Math.max(1, Math.min(rememberedZ > 0 ? rememberedZ : 1, zMax));
          nextState = updateCoordinates(currentState, currentState.y, currentState.x, targetZ, topology);
        }
      }
      break;
    }

    case COMMAND_EXIT_DETOUR: {
      if (isDetour) {
        nextState = updateCoordinates(currentState, currentState.y, currentState.x, 0, topology);
      }
      break;
    }

    case COMMAND_RESET_DETOUR_MEMORY: {
      if (typeof command === 'object' && command !== null && command.all === true) {
        nextState = resetDetourMemory(currentState);
        if (isDetour && currentState.z !== 1) {
          nextState = updateCoordinates(nextState, currentState.y, currentState.x, 1, topology);
        }
      } else {
        const targetY = (typeof command === 'object' && command !== null && Number.isInteger(command.y))
          ? command.y
          : currentState.y;
        const targetX = (typeof command === 'object' && command !== null && Number.isInteger(command.x))
          ? command.x
          : currentState.x;
        if (isValidCoordinate(topology, targetY, targetX, 0)) {
          nextState = resetDetourMemory(currentState, targetY, targetX);
          if (isDetour && targetY === currentState.y && targetX === currentState.x && currentState.z !== 1) {
            nextState = updateCoordinates(nextState, currentState.y, currentState.x, 1, topology);
          }
        }
      }
      break;
    }

    case COMMAND_JUMP_START: {
      if (!isDetour) {
        if (currentState.x !== 0 || currentState.isStickyEol || currentState.desiredX !== 0) {
          nextState = updateCoordinates(currentState, {
            y: currentState.y,
            x: 0,
            z: 0,
            desiredX: 0,
            isStickyEol: false
          }, topology);
        }
      } else {
        if (currentState.z !== 1) {
          nextState = updateCoordinates(currentState, currentState.y, currentState.x, 1, topology);
        }
      }
      break;
    }

    case COMMAND_JUMP_END: {
      if (!isDetour) {
        const xMax = getXMax(topology, currentState.y);
        if (currentState.x !== xMax || !currentState.isStickyEol) {
          nextState = updateCoordinates(currentState, {
            y: currentState.y,
            x: xMax,
            z: 0,
            desiredX: xMax,
            isStickyEol: true
          }, topology);
        }
      } else {
        const zMax = getZMax(topology, currentState.y, currentState.x);
        if (currentState.z !== zMax && zMax > 0) {
          nextState = updateCoordinates(currentState, currentState.y, currentState.x, zMax, topology);
        }
      }
      break;
    }

    case COMMAND_NEXT_SLIDE: {
      if (!isDetour) {
        const xMax = getXMax(topology, currentState.y);
        if (currentState.x < xMax) {
          nextState = updateCoordinates(currentState, {
            y: currentState.y,
            x: currentState.x + 1,
            z: 0,
            desiredX: currentState.x + 1,
            isStickyEol: false
          }, topology);
        } else {
          const yMax = getYMax(topology);
          if (currentState.y < yMax) {
            nextState = updateCoordinates(currentState, {
              y: currentState.y + 1,
              x: 0,
              z: 0,
              desiredX: 0,
              isStickyEol: false
            }, topology);
          }
        }
      } else {
        const zMax = getZMax(topology, currentState.y, currentState.x);
        if (currentState.z < zMax) {
          nextState = updateCoordinates(currentState, currentState.y, currentState.x, currentState.z + 1, topology);
        } else {
          const xMax = getXMax(topology, currentState.y);
          if (currentState.x < xMax) {
            nextState = updateCoordinates(currentState, {
              y: currentState.y,
              x: currentState.x + 1,
              z: 0,
              desiredX: currentState.x + 1,
              isStickyEol: false
            }, topology);
          } else {
            const yMax = getYMax(topology);
            if (currentState.y < yMax) {
              nextState = updateCoordinates(currentState, {
                y: currentState.y + 1,
                x: 0,
                z: 0,
                desiredX: 0,
                isStickyEol: false
              }, topology);
            } else {
              // At final detour of final slide: cleanly exit back to main track
              nextState = updateCoordinates(currentState, currentState.y, currentState.x, 0, topology);
            }
          }
        }
      }
      break;
    }

    case COMMAND_JUMP_TOP_ROW: {
      if (!isDetour) {
        if (currentState.y !== 0) {
          const targetX = resolveVerticalTargetX(topology, currentState, 0, verticalMemory);
          nextState = updateCoordinates(currentState, {
            y: 0,
            x: targetX,
            z: 0,
            desiredX: verticalMemory === 'sectionMemory' ? targetX : currentState.desiredX,
            isStickyEol: verticalMemory === 'sectionMemory' ? false : currentState.isStickyEol
          }, topology);
        }
      } else {
        feedback = { verticalLockedAttempt: true };
      }
      break;
    }

    case COMMAND_JUMP_BOTTOM_ROW: {
      if (!isDetour) {
        const yMax = getYMax(topology);
        if (currentState.y !== yMax) {
          const targetX = resolveVerticalTargetX(topology, currentState, yMax, verticalMemory);
          nextState = updateCoordinates(currentState, {
            y: yMax,
            x: targetX,
            z: 0,
            desiredX: verticalMemory === 'sectionMemory' ? targetX : currentState.desiredX,
            isStickyEol: verticalMemory === 'sectionMemory' ? false : currentState.isStickyEol
          }, topology);
        }
      } else {
        feedback = { verticalLockedAttempt: true };
      }
      break;
    }

    case COMMAND_JUMP_ROW: {
      if (!isDetour) {
        const yMax = getYMax(topology);
        const rawTarget = typeof command === 'object' && command !== null
          ? (command.targetY ?? command.y ?? 0)
          : 0;
        if (typeof rawTarget !== 'number' || !Number.isFinite(rawTarget)) {
          break;
        }
        const clampedY = Math.max(0, Math.min(Math.trunc(rawTarget), yMax));
        if (currentState.y !== clampedY) {
          const targetX = resolveVerticalTargetX(topology, currentState, clampedY, verticalMemory);
          nextState = updateCoordinates(currentState, {
            y: clampedY,
            x: targetX,
            z: 0,
            desiredX: verticalMemory === 'sectionMemory' ? targetX : currentState.desiredX,
            isStickyEol: verticalMemory === 'sectionMemory' ? false : currentState.isStickyEol
          }, topology);
        }
      } else {
        feedback = { verticalLockedAttempt: true };
      }
      break;
    }

    case COMMAND_NAVIGATE_TO: {
      if (typeof command === 'object' && command !== null) {
        const hasY = typeof command.y === 'number';
        const hasX = typeof command.x === 'number';
        const hasZ = typeof command.z === 'number';

        if (!hasY && !hasX && !hasZ) {
          break;
        }

        const targetY = hasY ? command.y : currentState.y;
        const targetX = hasX ? command.x : currentState.x;
        const targetZ = hasZ ? command.z : 0;

        if (isValidCoordinate(topology, targetY, targetX, targetZ)) {
          if (targetY !== currentState.y || targetX !== currentState.x || targetZ !== currentState.z) {
            nextState = updateCoordinates(currentState, {
              y: targetY,
              x: targetX,
              z: targetZ,
              desiredX: targetX,
              isStickyEol: false
            }, topology);
          }
        }
      }
      break;
    }

    case COMMAND_TOGGLE_MAP: {
      feedback = { toggleMap: true };
      break;
    }

    case COMMAND_TOGGLE_MENU: {
      feedback = { toggleMenu: true };
      break;
    }

    case COMMAND_TOGGLE_HELP: {
      feedback = { toggleHelp: true };
      break;
    }

    case COMMAND_TOGGLE_FULLSCREEN: {
      feedback = { toggleFullscreen: true };
      break;
    }

    case COMMAND_TOGGLE_HUD: {
      feedback = { toggleHud: true };
      break;
    }

    case COMMAND_TOGGLE_ORB: {
      feedback = { toggleOrb: true };
      break;
    }

    case COMMAND_TOGGLE_LASER: {
      feedback = { toggleLaser: true };
      break;
    }

    case COMMAND_TOGGLE_TELESTRATOR: {
      feedback = { toggleTelestrator: true };
      break;
    }

    case COMMAND_CLEAR_TELESTRATOR: {
      feedback = { clearTelestrator: true };
      break;
    }

    default:
      break;
  }

  const payload = buildStatePayload(topology, nextState, feedback, options);
  const frozenFeedback = Object.freeze({ ...feedback });

  return Object.freeze({
    state: nextState,
    payload,
    feedback: frozenFeedback
  });
}
