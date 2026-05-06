import { apiClient } from './httpClient';

/**
 * User profile returned from authentication
 */
export interface UserProfile {
  userId: string;
  email: string;
  role: string;
  name?: string;
}

/**
 * Login credentials
 */
export interface LoginCredentials {
  username: string;
  password: string;
}

/**
 * Login response from backend
 */
export interface LoginResponse {
  accessToken: string;
  user: UserProfile;
}

/**
 * Refresh token response from backend
 */
export interface RefreshTokenResponse {
  accessToken: string;
}

/**
 * Authentication Service
 * Handles login, logout, and token refresh operations
 */
export class AuthService {
  /**
   * Login with username and password
   * Stores access token in sessionStorage (refresh token handled by backend via httpOnly cookie)
   */
  async login(credentials: LoginCredentials): Promise<LoginResponse> {
    try {
      const response = await apiClient.post<LoginResponse>('/auth/login', credentials);
      const { accessToken, user } = response.data;
      
      // Store access token in sessionStorage
      sessionStorage.setItem('accessToken', accessToken);
      
      // Store user profile for quick access
      sessionStorage.setItem('user', JSON.stringify(user));
      
      return response.data;
    } catch (error: any) {
      console.error('Login error:', error);
      throw new Error(error.response?.data?.message || 'Login failed');
    }
  }

  /**
   * Logout user
   * Clears sessionStorage and calls backend logout endpoint to invalidate refresh token
   */
  async logout(): Promise<void> {
    try {
      // Call backend to invalidate refresh token (httpOnly cookie)
      await apiClient.post('/auth/logout');
    } catch (error) {
      console.error('Logout error:', error);
      // Continue with client-side cleanup even if backend call fails
    } finally {
      // Clear sessionStorage
      sessionStorage.removeItem('accessToken');
      sessionStorage.removeItem('user');
      sessionStorage.clear();
      
      // Redirect to login page
      window.location.href = '/login';
    }
  }

  /**
   * Refresh access token using refresh token (httpOnly cookie)
   * Updates sessionStorage with new access token
   */
  async refreshToken(): Promise<string> {
    try {
      const response = await apiClient.post<RefreshTokenResponse>('/auth/refresh');
      const { accessToken } = response.data;
      
      // Update sessionStorage with new access token
      sessionStorage.setItem('accessToken', accessToken);
      
      return accessToken;
    } catch (error: any) {
      console.error('Token refresh error:', error);
      
      // Clear sessionStorage and redirect to login
      sessionStorage.removeItem('accessToken');
      sessionStorage.removeItem('user');
      sessionStorage.clear();
      window.location.href = '/login?session=expired';
      
      throw new Error(error.response?.data?.message || 'Token refresh failed');
    }
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return !!sessionStorage.getItem('accessToken');
  }

  /**
   * Get current user profile from sessionStorage
   */
  getCurrentUser(): UserProfile | null {
    const userStr = sessionStorage.getItem('user');
    if (!userStr) return null;
    
    try {
      return JSON.parse(userStr) as UserProfile;
    } catch (error) {
      console.error('Error parsing user profile:', error);
      return null;
    }
  }

  /**
   * Get access token from sessionStorage
   */
  getAccessToken(): string | null {
    return sessionStorage.getItem('accessToken');
  }
}

// Export singleton instance
export const authService = new AuthService();
export default authService;
