import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import LoginScreen from '../screens/auth/LoginScreen';
import HomeScreen from '../screens/resident/HomeScreen';
import InviteVisitorScreen from '../screens/resident/InviteVisitorScreen';
import AccessHistoryScreen from '../screens/resident/AccessHistoryScreen';
import ScannerScreen from '../screens/guard/ScannerScreen';

export type ResidentStackParamList = {
  Home: undefined;
  InviteVisitor: undefined;
  AccessHistory: undefined;
};

export type GuardStackParamList = {
  Scanner: undefined;
};

const AuthStack = createNativeStackNavigator();
const ResidentStack = createNativeStackNavigator<ResidentStackParamList>();
const GuardStack = createNativeStackNavigator<GuardStackParamList>();

function ResidentNavigator() {
  return (
    <ResidentStack.Navigator>
      <ResidentStack.Screen name="Home" component={HomeScreen} options={{ title: 'Inicio' }} />
      <ResidentStack.Screen
        name="InviteVisitor"
        component={InviteVisitorScreen}
        options={{ title: 'Invitar visitante' }}
      />
      <ResidentStack.Screen
        name="AccessHistory"
        component={AccessHistoryScreen}
        options={{ title: 'Historial de accesos' }}
      />
    </ResidentStack.Navigator>
  );
}

function GuardNavigator() {
  return (
    <GuardStack.Navigator>
      <GuardStack.Screen
        name="Scanner"
        component={ScannerScreen}
        options={{ title: 'Escanear QR' }}
      />
    </GuardStack.Navigator>
  );
}

export default function RootNavigator() {
  const { user } = useAuth();

  return (
    <NavigationContainer>
      {!user && (
        <AuthStack.Navigator screenOptions={{ headerShown: false }}>
          <AuthStack.Screen name="Login" component={LoginScreen} />
        </AuthStack.Navigator>
      )}
      {user?.role === 'resident' && <ResidentNavigator />}
      {user?.role === 'guard' && <GuardNavigator />}
      {user?.role === 'admin' && <ResidentNavigator />}
    </NavigationContainer>
  );
}
