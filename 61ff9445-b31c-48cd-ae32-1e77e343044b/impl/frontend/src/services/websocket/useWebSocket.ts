import { useCallback, useEffect, useRef, useState } from 'react';
import { authService } from '../api/auth';

// WebSocket message type
interface WebSocketMessage {
  type: string;
  payload?: Record<string, unknown>;
}

// Subscription callback type
type SubscriptionCallback = (message: WebSocketMessage) => void;

// Hook return interface
interface UseWebSocketReturn {
  isConnected: boolean;
  subscribe: (eventType: string, callback: SubscriptionCallback) => void;
  unsubscribe: (eventType: string, callback: SubscriptionCallback) => void;
  disconnect: () => void;
  reconnect: () => void;
}

const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:4100/ws/notifications';
const HEARTBEAT_INTERVAL = 30000; // 30 seconds
const MAX_RECONNECT_ATTEMPTS = 10;
const BASE_RECONNECT_DELAY = 1000; // 1 second
const MAX_RECONNECT_DELAY = 16000; // 16 seconds

/**
 * Custom React hook for managing WebSocket connections with authentication,
 * automatic reconnection, heartbeat, and event subscription pattern.
 */
export const useWebSocket = (): UseWebSocketReturn => {
  // WebSocket instance reference
  const wsRef = useRef<WebSocket | null>(null);
  
  // Reconnection timeout reference
  const reconnectTimeoutRef = useRef<number | null>(null);
  
  // Heartbeat interval reference
  const heartbeatIntervalRef = useRef<number | null>(null);
  
  // Reconnection attempts counter
  const reconnectAttemptsRef = useRef<number>(0);
  
  // Subscriptions map: eventType -> Set of callbacks
  const subscriptionsRef = useRef<Map<string, Set<SubscriptionCallback>>>(
    new Map()
  );
  
  // Connection state
  const [isConnected, setIsConnected] = useState<boolean>(false);
  
  // Flag to track if disconnect was intentional
  const intentionalDisconnectRef = useRef<boolean>(false);

  /**
   * Start heartbeat interval to keep connection alive
   */
  const startHeartbeat = useCallback(() => {
    // Clear existing heartbeat
    if (heartbeatIntervalRef.current !== null) {
      clearInterval(heartbeatIntervalRef.current);
    }

    // Send ping every 30 seconds
    heartbeatIntervalRef.current = window.setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, HEARTBEAT_INTERVAL);
  }, []);

  /**
   * Stop heartbeat interval
   */
  const stopHeartbeat = useCallback(() => {
    if (heartbeatIntervalRef.current !== null) {
      clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = null;
    }
  }, []);

  /**
   * Handle incoming WebSocket messages
   */
  const handleMessage = useCallback((event: MessageEvent) => {
    try {
      const message: WebSocketMessage = JSON.parse(event.data);
      
      // Notify all subscribers for this message type
      const subscribers = subscriptionsRef.current.get(message.type);
      if (subscribers) {
        subscribers.forEach((callback) => {
          try {
            callback(message);
          } catch (error) {
            console.error('Error in WebSocket subscriber callback:', error);
          }
        });
      }
    } catch (error) {
      console.error('Failed to parse WebSocket message:', error);
    }
  }, []);

  /**
   * Connect to WebSocket server
   */
  const connect = useCallback(() => {
    // Check authentication
    if (!authService.isAuthenticated()) {
      console.warn('Cannot connect to WebSocket: user not authenticated');
      return;
    }

    // Get access token
    const accessToken = authService.getAccessToken();
    if (!accessToken) {
      console.warn('Cannot connect to WebSocket: no access token');
      return;
    }

    // Close existing connection if any
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    try {
      // Create WebSocket connection with JWT token
      const wsUrl = `${WS_URL}?token=${accessToken}`;
      const ws = new WebSocket(wsUrl);

      // Handle connection open
      ws.onopen = () => {
        console.log('WebSocket connected');
        setIsConnected(true);
        reconnectAttemptsRef.current = 0;
        intentionalDisconnectRef.current = false;
        startHeartbeat();
      };

      // Handle incoming messages
      ws.onmessage = handleMessage;

      // Handle connection close
      ws.onclose = (event) => {
        console.log('WebSocket disconnected', event.code, event.reason);
        setIsConnected(false);
        stopHeartbeat();

        // Attempt reconnection if not intentional disconnect and under max attempts
        if (
          !intentionalDisconnectRef.current &&
          reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS
        ) {
          // Calculate exponential backoff delay
          const delay = Math.min(
            BASE_RECONNECT_DELAY * Math.pow(2, reconnectAttemptsRef.current),
            MAX_RECONNECT_DELAY
          );

          console.log(
            `Reconnecting in ${delay}ms (attempt ${reconnectAttemptsRef.current + 1}/${MAX_RECONNECT_ATTEMPTS})`
          );

          // Schedule reconnection
          reconnectTimeoutRef.current = window.setTimeout(() => {
            reconnectAttemptsRef.current++;
            connect();
          }, delay);
        } else if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
          console.error('Max reconnection attempts reached');
        }
      };

      // Handle connection errors
      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
      };

      wsRef.current = ws;
    } catch (error) {
      console.error('Failed to create WebSocket connection:', error);
    }
  }, [handleMessage, startHeartbeat, stopHeartbeat]);

  /**
   * Disconnect from WebSocket server
   */
  const disconnect = useCallback(() => {
    intentionalDisconnectRef.current = true;

    // Clear reconnection timeout
    if (reconnectTimeoutRef.current !== null) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    // Stop heartbeat
    stopHeartbeat();

    // Close WebSocket connection
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    setIsConnected(false);
    reconnectAttemptsRef.current = 0;
  }, [stopHeartbeat]);

  /**
   * Manually trigger reconnection
   */
  const reconnect = useCallback(() => {
    disconnect();
    intentionalDisconnectRef.current = false;
    reconnectAttemptsRef.current = 0;
    connect();
  }, [connect, disconnect]);

  /**
   * Subscribe to WebSocket events
   */
  const subscribe = useCallback(
    (eventType: string, callback: SubscriptionCallback) => {
      if (!subscriptionsRef.current.has(eventType)) {
        subscriptionsRef.current.set(eventType, new Set());
      }
      subscriptionsRef.current.get(eventType)!.add(callback);
    },
    []
  );

  /**
   * Unsubscribe from WebSocket events
   */
  const unsubscribe = useCallback(
    (eventType: string, callback: SubscriptionCallback) => {
      const subscribers = subscriptionsRef.current.get(eventType);
      if (subscribers) {
        subscribers.delete(callback);
        if (subscribers.size === 0) {
          subscriptionsRef.current.delete(eventType);
        }
      }
    },
    []
  );

  // Effect to connect on mount and cleanup on unmount
  useEffect(() => {
    if (authService.isAuthenticated()) {
      connect();
    }

    // Cleanup on unmount
    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  return {
    isConnected,
    subscribe,
    unsubscribe,
    disconnect,
    reconnect,
  };
};
