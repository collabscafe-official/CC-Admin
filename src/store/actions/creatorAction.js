import collabs from "../../config/collabs";
import { GET_CREATORS } from "../types";
import { toast } from "react-toastify";

export const getCreators = (limit = 10, page = 1, is_active = '', is_email_verified = '', is_profile_completed = '', is_approved_by_admin = '', is_featured = '', country = '', state = '', city = '', gender = '', callback, q = '', ig_connected = '') => {
    return async (dispatch) => {
        try {
            // Build query parameters - only include non-empty values
            const params = new URLSearchParams();
            params.append('limit', limit);
            params.append('page', page);
            
            if (is_active !== '') params.append('is_active', is_active);
            if (is_email_verified !== '') params.append('is_email_verified', is_email_verified);
            if (is_profile_completed !== '') params.append('is_profile_completed', is_profile_completed);
            if (is_approved_by_admin !== '') params.append('is_approved_by_admin', is_approved_by_admin);
            if (is_featured !== '') params.append('is_featured', is_featured);
            if (country !== '') params.append('country', country);
            if (state !== '') params.append('state', state);
            if (city !== '') params.append('city', city);
            if (gender !== '') params.append('gender', gender);
            // Server-side search across all creators (name, @username, email, phone)
            if (q) params.append('q', q);
            // Instagram Login: '1' connected, '0' has Instagram but not connected
            if (ig_connected !== '') params.append('ig_connected', ig_connected);
            
            const queryString = params.toString();
            const response = await collabs.get(`/admin/influencers/list?${queryString}`);
            
            if (response.data.success) {
                dispatch({ type: GET_CREATORS, payload: response.data.data });
                callback(true);
            } else {
                dispatch({ type: GET_CREATORS, payload: null });
                toast.error('Failed to get creators');
                callback(false);
            }
        } catch (error) {
            dispatch({ type: GET_CREATORS, payload: null });
            toast.error('Failed to get creators');
            callback(false);
        }
    }
}

export const approveCreator = (id, callback) => {
    return async (dispatch) => {
        try {
            const response = await collabs.put(`/admin/influencers/approve`, {
                _id: id,
            });
            if (response.data.success) {
                toast.success(response.data.message);
                callback(true);
            } else {
                callback(false);
            }
        } catch (error) {
            toast.error(error.response.data.message || 'Failed to approve creator');
            callback(false);
        }
    }
}

// Decline a creator with selected reason codes + optional custom note.
// Mirrors approveCreator's shape so InfluencerDetail can swap them.
export const declineCreator = (id, reasons, customNote, callback) => {
    return async (dispatch) => {
        try {
            const response = await collabs.put(`/admin/influencers/decline`, {
                _id: id,
                reasons,
                custom_note: customNote || '',
            });
            if (response.data.success) {
                toast.success(response.data.message || 'Creator declined and notified.');
                callback(true);
            } else {
                callback(false);
            }
        } catch (error) {
            toast.error(error?.response?.data?.message || 'Failed to decline creator');
            callback(false);
        }
    }
}

export const deleteCreator = (id, callback) => {
    return async (dispatch) => {
        try {
            const response = await collabs.delete(`/admin/influencers/delete`, {
                _id: id,
            });
            if (response.data.success) {
                toast.success(response.data.message);
                callback(true);
            } else {
                callback(false);
            }
        } catch (error) {
            toast.error(error.response.data.message || 'Failed to approve creator');
            callback(false);
        }
    }
}
// Deactivate / reactivate a creator. Returns true on success.
export const setCreatorActive = async (id, active, reason = '', notify = true) => {
    try {
        const response = await collabs.post('/admin/influencers/set-active', { influencer_id: id, active, reason, notify });
        if (response.data?.success) {
            toast.success(response.data.message, { autoClose: 8000 });
            return true;
        }
        toast.error(response.data?.message || 'Could not update creator');
        return false;
    } catch (error) {
        toast.error(error?.response?.data?.message || 'Could not update creator');
        return false;
    }
}
