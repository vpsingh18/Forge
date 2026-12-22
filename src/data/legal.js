// Legal texts people agree to. Raise LEGAL_VERSION whenever a text changes: everyone is then asked again.
export const LEGAL_VERSION = '2026-12-draft-2'

// Which documents each role must accept before using the app
export const REQUIRED_CONSENTS = { owner: ['terms', 'privacy'], trainer: ['terms', 'privacy'], member: ['health_data'] }

export const LEGAL_DOCS = {
    terms: {
        title: 'Terms of Service',
        intro: 'These terms apply between Forge and the gym that uses it. By accepting them, you confirm you are authorised to accept them for your gym.',
        sections: [
            ['Your account', 'You are responsible for the people you add to Forge and for keeping your login safe. Only add members and trainers who belong to your gym.'],
            ['Free trial and payment', 'New gyms get a free trial. After it ends, you need a paid subscription to keep making changes. Prices are shown before you pay. Subscriptions renew automatically until you cancel.'],
            ['If a payment fails', 'You have 7 days to fix a failed renewal. After that your gym becomes read-only: you can still see and export your data, but not change it.'],
            ['Your data', 'Your gym’s data belongs to your gym. You decide what to record and are responsible for having your members’ permission to record it. Forge processes that data only to provide the service to you.'],
            ['Fair use', 'Don’t use Forge to break the law, send spam, or try to access another gym’s data.'],
            ['Health information', 'Forge is a record-keeping tool. Workout, diet and body measurements shown in it are not medical advice.'],
            ['Service and liability', 'We work to keep Forge available and correct, but can’t promise it will never be interrupted. Our total liability is limited to what your gym paid us in the last 12 months.'],
            ['Ending the service', 'You can stop using Forge at any time. Export your data before you leave. We may suspend an account that breaks these terms.'],
            ['Changes', 'If we change these terms, we’ll ask you to accept the new version when you next sign in.'],
        ],
    },
    privacy: {
        title: 'Privacy Policy',
        intro: 'This policy explains what Forge records about gym owners, trainers and members, and how it is used.',
        sections: [
            ['What we record', 'Account details (name, email, phone), membership and payment records, attendance, workouts, diet plans, messages, body measurements and progress photos. For enquiries, a gym may also record a contact’s name, phone number and interests.'],
            ['Who decides', 'Each gym decides what to record about its members and is responsible for it. Forge stores and processes that information on the gym’s behalf.'],
            ['How it is used', 'Only to run the service: managing memberships, training, attendance and communication within the gym. We don’t sell personal data or use it for advertising.'],
            ['Who can see it', 'People in the same gym, according to their role. A gym can never see another gym’s data. Forge’s own team sees each gym’s name, its owner’s name and email, and how many active members it has. Members can see the names, points and workout counts of members on their gym’s leaderboard.'],
            ['Companies that help us', 'We use Supabase (database and login), Vercel (website hosting), Resend (email) and Razorpay (gym subscription payments).'],
            ['How long it is kept', 'For as long as the gym keeps the record. When a gym removes a member, their login stops working and their profile, workouts, attendance, measurements and photos are deleted. Payment records are kept for the gym’s accounts.'],
            ['Members under 18', 'They can use the app only after their gym has recorded a parent or guardian’s consent. We keep the parent’s name and phone number, and when the gym recorded it.'],
            ['Your rights', 'You can ask to see, correct or delete your information, or withdraw consent. Members should ask their gym first; the gym can contact Forge for help.'],
        ],
    },
    health_data: {
        title: 'Health Data Consent',
        intro: 'Your gym uses Forge to plan your training and track your progress. To do that, it records information about your body and health.',
        sections: [
            ['What is recorded', 'Your age, gender, weight, height, body measurements (such as body fat and muscle mass), workouts, diet plan and attendance.'],
            ['Why', 'To build your workout and diet plans and to show your progress over time. It is not used for advertising and is never sold.'],
            ['Progress photos', 'These are optional. Your trainer can add photos of you only if you allow it, and you can change your mind at any time. Photos already added stay until you ask your gym to delete them.'],
            ['Who can see it', 'You, and your gym’s owner and trainers. Other members can’t see your measurements, diet or photos.'],
            ['Your choice', 'You can ask your gym to correct or delete this information, or withdraw your consent, at any time. Without consent you can’t use the Forge app, but your gym membership isn’t affected.'],
        ],
    },
}
