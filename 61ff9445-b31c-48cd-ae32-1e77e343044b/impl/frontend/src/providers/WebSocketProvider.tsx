import React, { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { useWebSocket } from '../services/websocket/useWebSocket';

/**
 * Type definition for subscription callback functions
 */
type SubscriptionCallback = (data: { type: string; payload?: Record<string, unknown> }) => void;

/**
 * Type definition for the WebSocket context value
 * Matches the return type of useWebSocket hook
 */
interface WebSocketContextType {
  /** Indicates whether the WebSocket connection is currently active */
  isConnected: boolean;
  /** Subscribe to WebSocket events by type */
  subscribe: (eventType: string, callback: SubscriptionCallback) => void;
  /** Unsubscribe from WebSocket events */
  unsubscribe: (eventType: string, callback: SubscriptionCallback) => void;
  /** Manually disconnect the WebSocket connection */
  disconnect: () => void;
  /** Manually reconnect the WebSocket connection */
  reconnect: () => void;
}

/**
 * WebSocket Context
 * Provides global access to WebSocket connection state and methods
 */
const WebSocketContext = createContext<WebSocketContextType | null>(null);

/**
 * Props for the WebSocketProvider component
 */
interface WebSocketProviderProps {
  /** Child components that will have access to the WebSocket context */
  children: ReactNode;
}

/**
 * WebSocketProvider Component
 * 
 * Manages the global WebSocket connection state and provides it to all child components.
 * Should be placed high in the component tree, typically near the root of the application.
 * 
 * @example
 * ```tsx
 * function App() {
 *   return (
 *     <WebSocketProvider>
 *       <YourComponents />
 *     </WebSocketProvider>
 *   );
 * }
 * ```
 * 
 * @param props - Component props
 * @returns Provider component wrapping children
 */
export const WebSocketProvider: React.FC<WebSocketProviderProps> = ({ children }) => {
  // Initialize WebSocket connection using the custom hook
  const webSocketValue = useWebSocket();

  return (
    <WebSocketContext.Provider value={webSocketValue}>
      {children}
    </WebSocketContext.Provider>
  );
};

/**
 * Custom hook to access the WebSocket context
 * 
 * Provides type-safe access to the WebSocket connection state and methods.
 * Must be used within a component that is a descendant of WebSocketProvider.
 * 
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { isConnected, subscribe, unsubscribe } = useWebSocketContext();
 *   
 *   useEffect(() => {
 *     const handleMessage = (data) => {
 *       console.log('Received:', data);
 *     };
 *     
 *     subscribe('message', handleMessage);
 *     
 *     return () => {
 *       unsubscribe('message', handleMessage);
 *     };
 *   }, [subscribe, unsubscribe]);
 *   
 *   return <div>Connected: {isConnected ? 'Yes' : 'No'}</div>;
 * }
 * ```
 * 
 * @throws {Error} If used outside of WebSocketProvider
 * @returns WebSocket context value with connection state and methods
 */
export const useWebSocketContext = (): WebSocketContextType => {
  const context = useContext(WebSocketContext);
  
  if (!context) {
    throw new Error(
      'useWebSocketContext must be used within a WebSocketProvider. ' +
      'Please wrap your component tree with <WebSocketProvider>.'
    );
  }
  
  return context;
};

/**
 * Export the context itself for advanced use cases
 * (e.g., using with Context.Consumer)
 */
export { WebSocketContext };
