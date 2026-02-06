require('dotenv').config();

const express = require('express');
const cors = require('cors');
const multer = require('multer'); // Import Multer
const supabase = require('./config/supabaseClient'); 

const app = express();
const upload = multer({ storage: multer.memoryStorage() }); // Store files in RAM temporarily

app.use(cors());
app.use(express.json());

// 1. Root Test
app.get('/', (req, res) => {
    res.send('Recruitment Portal Server is Running (With File Upload)');
});

// 2. Test DB
app.get('/api/test-db', async (req, res) => {
    try {
        const { data, error } = await supabase.from('jobpostings').select('job_id').limit(1);
        if (error) throw error;
        res.json({ status: "Success", message: "Connected to Supabase!", data });
    } catch (err) {
        res.status(500).json({ status: "Error", error: err.message });
    }
});

// 3. Get Jobs
app.get('/api/jobs', async (req, res) => {
    try {
        const { data, error } = await supabase.from('jobpostings').select('*').eq('job_status', 'Open'); 
        if (error) throw error;
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 4. Submit Application (NOW WITH FILES)
// We tell the server to expect 3 specific file fields
const uploadFields = upload.fields([
    { name: 'resume', maxCount: 1 },
    { name: 'coverLetter', maxCount: 1 },
    { name: 'prcId', maxCount: 1 }
]);

app.post('/api/apply', uploadFields, async (req, res) => {
    console.log("Received Text Data:", req.body); 
    
    // Check if files arrived
    const files = req.files || {};
    console.log("Received Files:", Object.keys(files));

    const { 
        firstName, lastName, middleInitial, suffix, 
        nationality, birthday, age, email, contactNumber, 
        region, province, city, barangay, detailedAddress 
    } = req.body;

    try {
        const applicantNo = 'APP-' + Date.now();
        const tempPassword = (lastName || 'USER').toUpperCase() + '123';

        // --- HELPER FUNCTION TO UPLOAD FILE ---
        const uploadFileToSupabase = async (fileObject) => {
            if (!fileObject) return null;
            
            const file = fileObject[0]; // Multer gives an array
            // Create a unique name: timestamp_filename
            const fileName = `${Date.now()}_${file.originalname}`;
            
            // Upload to 'resumes' bucket
            const { data, error } = await supabase
                .storage
                .from('resumes') // Make sure this matches your Bucket Name
                .upload(fileName, file.buffer, {
                    contentType: file.mimetype
                });

            if (error) throw error;

            // Get Public URL
            const { data: publicUrlData } = supabase
                .storage
                .from('resumes')
                .getPublicUrl(fileName);
                
            return publicUrlData.publicUrl;
        };

        // Upload the 3 files (if they exist)
        const resumeUrl = await uploadFileToSupabase(files['resume']);
        const coverLetterUrl = await uploadFileToSupabase(files['coverLetter']);
        const prcIdUrl = await uploadFileToSupabase(files['prcId']);

        // DATA CLEANING
        const cleanAge = parseInt(age) || 0; 
        const cleanContact = contactNumber ? contactNumber.replace(/\D/g, '') : null;

        // INSERT INTO DATABASE (With URLs)
        const { data, error } = await supabase
            .from('applicant') 
            .insert([{ 
                applicant_no: applicantNo,
                password: tempPassword,
                first_name: firstName,
                last_name: lastName,
                middle_initial: middleInitial,
                suffix: suffix,
                nationality: nationality,
                birthday: birthday,
                age: cleanAge,
                email: email,
                contact_number: cleanContact,
                region: region,
                province: province,
                city_municipality: city,
                barangay: barangay,
                detailed_address: detailedAddress,
                // NEW COLUMNS:
                resume_url: resumeUrl,
                cover_letter_url: coverLetterUrl,
                prc_id_url: prcIdUrl
            }])
            .select();

        if (error) {
            console.error("Supabase Insert Error:", error);
            throw error;
        }

        res.status(201).json({ message: "Application submitted!", applicantId: applicantNo });

    } catch (err) {
        console.error("Server Error:", err.message);
        res.status(500).json({ error: err.message });
    }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port ${PORT}`);
});