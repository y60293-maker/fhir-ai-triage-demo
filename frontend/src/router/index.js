import { createRouter, createWebHistory } from 'vue-router';
import PatientView from '../views/PatientView.vue';
import DoctorView from '../views/DoctorView.vue';
import LaunchView from '../views/LaunchView.vue';
import CallbackView from '../views/CallbackView.vue';
import PatientDetailView from '../views/PatientDetailView.vue';

const routes = [
    {
        path: '/',
        name: 'Patient',
        component: PatientView,
    },
    {
        path: '/doctor',
        name: 'Doctor',
        component: DoctorView,
    },
    { path: '/launch', name: 'Launch', component: LaunchView },
    { path: '/callback', name: 'Callback', component: CallbackView },
    {
        path: '/doctor/patient/:patientId',
        name: 'PatientDetail',
        component: PatientDetailView,
    },
];

const router = createRouter({
    history: createWebHistory(),
    routes,
});

export default router;