"use client";
import React, { createContext, useState, useEffect } from "react";
import pb from "@/lib/pocketbase";
import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import {
    baseUsername,
    usernameWithSuffix,
    classifyCreateUserError,
    OtpError,
    otpErrorFromStatus,
} from "@/lib/otp-signup";

interface AuthContextType {
    user: any;
    token: string | null;
    isAuthenticated: boolean;
    login: (data: any) => Promise<void>;
    signup: (data: any) => Promise<void>;
    requestOtp: (email: string) => Promise<{ success: boolean; otpId?: string }>;
    verifyOtp: (otpId: string, code: string) => Promise<any>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextType>({
    user: null,
    token: null,
    isAuthenticated: false,
    login: async () => { },
    signup: async () => { },
    requestOtp: async () => { return { success: false } },
    verifyOtp: async () => { },
    logout: () => { },
});

export const AuthProvider = ({ children }: { children: React.ReactElement }) => {
    const [user, setUser] = useState<any>(pb.authStore.model);
    const [token, setToken] = useState<string | null>(pb.authStore.token);
    const [isAuthenticated, setIsAuthenticated] = useState(pb.authStore.isValid);
    const router = useRouter();

    useEffect(() => {
        const unsubscribe = pb.authStore.onChange((token, model) => {
            setToken(token);
            setUser(model);
            setIsAuthenticated(pb.authStore.isValid);
        });

        return () => {
            unsubscribe();
        };
    }, []);

    // Tie analytics to the account id (no email or other PII) so repeat buyers can be followed
    useEffect(() => {
        if (user?.id) posthog.identify(user.id);
    }, [user?.id]);

    const login = async (data: any) => {
        try {
            await pb.collection("users").authWithPassword(data.email, data.password);
            router.push("/account");
            router.refresh();
        } catch (error: any) {
            throw error;
        }
    };

    const signup = async (data: any) => {
        try {
            await pb.collection("users").create({
                email: data.email
            });
            // Optionally login after signup
            await login({ email: data.email, password: data.password });
        } catch (error: any) {
            throw error;
        }
    };

    // Helper function to generate a cryptographically strong random password
    const generateStrongPassword = (): string => {
        const length = 32;
        const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+-=[]{}|;:,.<>?";
        let password = "";

        // Use crypto.getRandomValues for cryptographically secure random numbers
        const randomValues = new Uint32Array(length);
        crypto.getRandomValues(randomValues);

        for (let i = 0; i < length; i++) {
            password += charset[randomValues[i] % charset.length];
        }

        return password;
    };

    const createAccount = async (email: string, username: string) => {
        // Random password the customer never uses: sign-in is by emailed code only
        const randomPassword = generateStrongPassword();
        await pb.collection("users").create({
            email,
            username,
            password: randomPassword,
            passwordConfirm: randomPassword,
            emailVisibility: true,
        });
    };

    // Make sure an account exists for this email, so PocketBase sends a real code.
    // PocketBase answers requestOTP for an unknown email with a dummy otpId and sends
    // nothing, so a failed create must not be silently ignored.
    const ensureAccount = async (email: string) => {
        const usernames = [baseUsername(email), usernameWithSuffix(email), usernameWithSuffix(email)];
        for (const username of usernames) {
            try {
                await createAccount(email, username);
                return;
            } catch (err) {
                const failure = classifyCreateUserError(err);
                if (failure === 'exists' || failure === 'server_managed' || failure === 'unknown') return;
                if (failure === 'username_taken') continue;
                // The server creates the account itself when the code is requested
                // (pocketbase/pb_hooks/hotmix_otp_guard.pb.js), so carry on to that
                if (failure === 'rate_limited') return;
                if (failure === 'network') throw new OtpError('network', err);
                throw new OtpError('send_failed', err);
            }
        }
        // Every username was refused: the code request below would send nothing
        throw new OtpError('send_failed');
    };

    const requestOtp = async (email: string) => {
        // Trim only: existing accounts may have been created with capital letters
        const normalizedEmail = email.trim();
        await ensureAccount(normalizedEmail);

        try {
            const response = await pb.collection("users").requestOTP(normalizedEmail);
            return { success: true, otpId: response.otpId };
        } catch (err) {
            throw otpErrorFromStatus(err, 'send_failed');
        }
    };

    const verifyOtp = async (otpId: string, code: string) => {
        try {
            // authenticate with the requested OTP id and the email password
            const authData = await pb.collection('users').authWithOTP(
                otpId,
                code,
            );

            // Update state immediately (though the subscription should handle it too)
            setToken(pb.authStore.token);
            setUser(pb.authStore.model);
            setIsAuthenticated(pb.authStore.isValid);

            router.push("/account");
            router.refresh();
            return authData;
        } catch (error) {
            // PocketBase gives the same 400 for a wrong and an expired code
            throw otpErrorFromStatus(error, 'invalid_code');
        }
    };

    const logout = () => {
        pb.authStore.clear();
        posthog.reset();
        router.push("/");
        router.refresh();
    };

    return (
        <AuthContext.Provider value={{ user, token, isAuthenticated, login, signup, requestOtp, verifyOtp, logout }}>
            {children}
        </AuthContext.Provider>
    );
};

export default AuthContext;
