/**
 * @file input.js
 * @description Inbound Navigation Port driving the Core Domain.
 *
 * Exposes the Command Dispatcher and re-exports all command constants so
 * Inbound Adapters depend strictly on this Port rather than Core internals.
 * Pure JavaScript ES module with zero dependencies on window, document, DOM, or CSS.
 */

import { createDeckTopology, isBrandedTopology } from '../core/model.js';
import { createInitialState, cloneState, isValidStateForTopology } from '../core/state.js';
import {
  COMMANDS,
  COMMAND_MOVE_LEFT,
  COMMAND_MOVE_RIGHT,
  COMMAND_MOVE_UP,
  COMMAND_MOVE_DOWN,
  COMMAND_ENTER_DETOUR,
  COMMAND_EXIT_DETOUR,
  COMMAND_RESET_DETOUR_MEMORY,
  COMMAND_JUMP_START,
  COMMAND_JUMP_END,
  COMMAND_NAVIGATE_TO,
  COMMAND_TOGGLE_MAP,
  COMMAND_TOGGLE_MENU,
  COMMAND_TOGGLE_HELP,
  COMMAND_NEXT_SLIDE,
  COMMAND_JUMP_TOP_ROW,
  COMMAND_JUMP_BOTTOM_ROW,
  COMMAND_JUMP_ROW,
  COMMAND_TOGGLE_FULLSCREEN,
  COMMAND_TOGGLE_HUD,
  COMMAND_TOGGLE_ORB,
  COMMAND_TOGGLE_LASER,
  COMMAND_TOGGLE_TELESTRATOR,
  COMMAND_CLEAR_TELESTRATOR,
  processCommand,
  buildStatePayload
} from '../core/navigator.js';
import { createSubscriberRegistry } from './output.js';

export {
  COMMANDS,
  COMMAND_MOVE_LEFT,
  COMMAND_MOVE_RIGHT,
  COMMAND_MOVE_UP,
  COMMAND_MOVE_DOWN,
  COMMAND_ENTER_DETOUR,
  COMMAND_EXIT_DETOUR,
  COMMAND_RESET_DETOUR_MEMORY,
  COMMAND_JUMP_START,
  COMMAND_JUMP_END,
  COMMAND_NAVIGATE_TO,
  COMMAND_TOGGLE_MAP,
  COMMAND_TOGGLE_MENU,
  COMMAND_TOGGLE_HELP,
  COMMAND_NEXT_SLIDE,
  COMMAND_JUMP_TOP_ROW,
  COMMAND_JUMP_BOTTOM_ROW,
  COMMAND_JUMP_ROW,
  COMMAND_TOGGLE_FULLSCREEN,
  COMMAND_TOGGLE_HUD,
  COMMAND_TOGGLE_ORB,
  COMMAND_TOGGLE_LASER,
  COMMAND_TOGGLE_TELESTRATOR,
  COMMAND_CLEAR_TELESTRATOR
};

/**
 * Determines whether the second argument to createCommandDispatcher is a
 * legacy initialState object or an options bag `{ initialState?, config?, navigation?, customCommands?, onError? }`.
 * @private
 */
function parseDispatcherArgs(secondArg) {
  if (secondArg === null || secondArg === undefined) {
    return { initialState: null, navOptions: {}, onError: null };
  }
  if (typeof secondArg !== 'object' || Array.isArray(secondArg)) {
    throw new TypeError('Second argument to createCommandDispatcher must be a state object or options object.');
  }

  // Detect legacy positional initialState positively (has lastX/lastZ or numeric y/x/z without options wrapper),
  // treating empty objects `{}` and option bags as options objects.
  const isLegacyState = (
    !('initialState' in secondArg) &&
    !('config' in secondArg) &&
    !('navigation' in secondArg) &&
    !('continuousWrap' in secondArg) &&
    !('verticalMemory' in secondArg) &&
    !('customCommands' in secondArg) &&
    !('onError' in secondArg) &&
    (
      'lastX' in secondArg ||
      'lastZ' in secondArg ||
      typeof secondArg.y === 'number' ||
      typeof secondArg.x === 'number' ||
      typeof secondArg.z === 'number'
    )
  );

  if (!isLegacyState) {
    const navOptions = {
      navigation: secondArg.navigation || secondArg.config?.navigation || {
        continuousWrap: secondArg.continuousWrap,
        verticalMemory: secondArg.verticalMemory
      },
      customCommands: secondArg.customCommands || null
    };
    return {
      initialState: secondArg.initialState ?? null,
      navOptions,
      onError: typeof secondArg.onError === 'function' ? secondArg.onError : null
    };
  }

  // Legacy positional custom initialState
  return { initialState: secondArg, navOptions: {}, onError: null };
}

/**
 * Creates a navigation command dispatcher bound to a presentation topology.
 *
 * @param {object|Array<object>} topologyInput - Deck topology object or raw sections array.
 * @param {object} [initialStateOrOptions=null] - Optional initial state OR options `{ initialState, config, navigation, customCommands, onError }`.
 * @returns {Readonly<{
 *   dispatch: (command: string|{type: string}) => Readonly<{state: object, payload: object, feedback: object}>,
 *   subscribe: (listener: (event: object) => void, options?: { filter?: (event: object) => boolean }) => (() => void),
 *   registerCommand: (name: string, handler: Function) => (() => void),
 *   getState: () => Readonly<object>,
 *   getPayload: () => Readonly<object>,
 *   getTopology: () => Readonly<object>
 * }>}
 */
export function createCommandDispatcher(topologyInput, initialStateOrOptions = null) {
  if (topologyInput === null || typeof topologyInput !== 'object') {
    throw new TypeError('Topology input must be a non-null object or array.');
  }

  const topology = isBrandedTopology(topologyInput)
    ? topologyInput
    : createDeckTopology(topologyInput);

  const { initialState, navOptions, onError } = parseDispatcherArgs(initialStateOrOptions);

  // Maintain mutable map of registered custom commands for plugin extensibility
  const customCommands = new Map();
  if (navOptions.customCommands instanceof Map) {
    for (const [k, v] of navOptions.customCommands.entries()) {
      if (typeof v === 'function') customCommands.set(k, v);
    }
  } else if (navOptions.customCommands && typeof navOptions.customCommands === 'object') {
    for (const [k, v] of Object.entries(navOptions.customCommands)) {
      if (typeof v === 'function') customCommands.set(k, v);
    }
  }

  const effectiveNavOptions = {
    navigation: navOptions.navigation || {},
    customCommands
  };

  let currentState;
  if (initialState !== null && initialState !== undefined) {
    if (
      typeof initialState !== 'object' ||
      !Array.isArray(initialState.lastX) ||
      !Array.isArray(initialState.lastZ)
    ) {
      throw new TypeError('Custom initialState must be a valid state object with lastX and lastZ arrays.');
    }
    if (!isValidStateForTopology(topology, initialState)) {
      throw new RangeError('Custom initialState violates topology bounds or mode invariants.');
    }
    currentState = cloneState(initialState);
  } else {
    currentState = createInitialState(topology);
  }

  let currentPayload = buildStatePayload(topology, currentState, {}, effectiveNavOptions);
  const registry = createSubscriberRegistry({ onError });

  // FIFO queue for re-entrant dispatches triggered inside subscribers
  const MAX_REENTRANT_DISPATCHES = 64;
  let isDispatching = false;
  const dispatchQueue = [];

  function executeDispatch(command) {
    const previousState = currentState;
    const previousPayload = currentPayload;

    const result = processCommand(topology, currentState, command, effectiveNavOptions);
    currentState = result.state;
    currentPayload = result.payload;

    const commandName = (typeof command === 'object' && command !== null)
      ? command.type
      : command;

    const changed = previousState !== currentState;

    const event = Object.freeze({
      ...currentPayload,
      state: currentState,
      payload: currentPayload,
      previousPayload,
      previousState,
      command: commandName,
      changed,
      feedback: result.feedback
    });

    registry.notify(event);
    return result;
  }

  /**
   * Dispatches an abstract navigation command into the Core Domain state machine.
   * Re-entrant dispatches invoked from inside subscribers are queued FIFO so
   * every subscriber sees events in strict causal order.
   */
  function dispatch(command) {
    if (isDispatching) {
      dispatchQueue.push(command);
      return Object.freeze({
        state: currentState,
        payload: currentPayload,
        feedback: Object.freeze({}),
        queued: true
      });
    }

    isDispatching = true;
    let primaryResult;
    try {
      primaryResult = executeDispatch(command);
      let drained = 0;
      while (dispatchQueue.length > 0) {
        if (++drained > MAX_REENTRANT_DISPATCHES) {
          throw new RangeError(
            `Exceeded maximum re-entrant dispatch depth (${MAX_REENTRANT_DISPATCHES}). Check for cyclic subscriber dispatches.`
          );
        }
        const queuedCommand = dispatchQueue.shift();
        executeDispatch(queuedCommand);
      }
    } finally {
      isDispatching = false;
      dispatchQueue.length = 0;
    }

    return primaryResult;
  }

  /**
   * Registers an additional custom command handler on this dispatcher without
   * modifying Core navigator source code.
   *
   * @param {string} name - Command identifier.
   * @param {(topology: object, state: object, command: object|string) => { state?: object, feedback?: object }} handler
   * @returns {() => void} Unregister function.
   */
  function registerCommand(name, handler) {
    if (typeof name !== 'string' || name.trim().length === 0) {
      throw new TypeError('Command name must be a non-empty string.');
    }
    if (typeof handler !== 'function') {
      throw new TypeError('Command handler must be a function.');
    }
    const key = name.trim();
    customCommands.set(key, handler);
    return () => {
      if (customCommands.get(key) === handler) {
        customCommands.delete(key);
      }
    };
  }

  /**
   * Subscribes an outbound listener to receive state transitions.
   * Immediately invokes the listener with the current state payload for instant hydration.
   * Rolls back registration if the initial hydration call throws.
   */
  function subscribe(listener, options = {}) {
    if (typeof listener !== 'function') {
      throw new TypeError('Subscriber listener must be a function.');
    }

    const filter = options && typeof options.filter === 'function' ? options.filter : null;
    const wrapped = filter
      ? (event) => {
          if (filter(event)) listener(event);
        }
      : listener;

    const unsubscribe = registry.subscribe(wrapped);

    const hydrationEvent = Object.freeze({
      ...currentPayload,
      state: currentState,
      payload: currentPayload,
      previousPayload: null,
      previousState: null,
      command: null,
      changed: false,
      feedback: Object.freeze({})
    });

    try {
      wrapped(hydrationEvent);
    } catch (err) {
      unsubscribe();
      throw err;
    }

    return unsubscribe;
  }

  function getState() {
    return currentState;
  }

  function getPayload() {
    return currentPayload;
  }

  function getTopology() {
    return topology;
  }

  return Object.freeze({
    dispatch,
    subscribe,
    registerCommand,
    getState,
    getPayload,
    getTopology
  });
}
